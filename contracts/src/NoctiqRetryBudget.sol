// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {NoctiqAttemptMath} from "./NoctiqAttemptMath.sol";

/// @title NoctiqRetryBudget
/// @notice One compute budget per task, shared by every attempt (retry) of that task, on Robinhood Chain.
///
///  Roles and powers (nothing else exists: no owner, no admin, no fee, no pause, no upgrade):
///  - Manager (the wallet that opens a task): sets the budget in milliseconds and a price in wei per second (0 = budget
///    only, no ETH), names ONE runner, may change the runner or add budget while no attempt is running, may close the
///    task. It cannot touch an attempt that is running until that attempt's allowance plus GRACE has passed.
///  - Runner (an address the manager named): starts an attempt (which reserves everything that is left) and reports how
///    long it ran, its status and a hash of its output. A report above the reserved allowance is cut to the allowance
///    and closes the task. The runner can report directly or sign EIP-712 reports that anyone may submit (so a runner
///    key needs no ETH for gas). The runner cannot change the budget, the price or the payee.
///  - Anyone: reads every task, attempt and bill; submits runner-signed reports; nothing else.
///
///  Money (only when price > 0): the manager holds holdFor(budget, price) wei at opening. Each finished attempt moves
///  costOf(duration, price) from the task's hold to the runner's balance. When the task ends (success, budget used up,
///  or closed by the manager) what is left is moved to the manager's balance. Balances are paid out by withdraw() to
///  the account itself (pull payments). The contract never sends ETH anywhere else.
contract NoctiqRetryBudget {
    // ------------------------------------------------------------------ limits
    uint64 public constant MIN_BUDGET_MS = 100;
    /// @notice 7 days of compute per task at most.
    uint64 public constant MAX_BUDGET_MS = 604_800_000;
    /// @notice 1 ETH per second at most (a typo guard, not a market price).
    uint128 public constant MAX_PRICE_WEI_PER_SECOND = 1 ether;
    uint32 public constant MAX_ATTEMPTS = 1000;
    uint256 public constant MAX_LABEL_BYTES = 64;
    /// @notice After a running attempt's allowance has passed, the runner still has this long to report before the
    ///         manager may close the task (the attempt is then recorded as abandoned, 0 ms, 0 cost).
    uint64 public constant GRACE = 1 hours;

    // ------------------------------------------------------------------ states
    uint8 public constant TASK_OPEN = 1;
    uint8 public constant TASK_SUCCEEDED = 2;
    uint8 public constant TASK_EXHAUSTED = 3;
    uint8 public constant TASK_CLOSED = 4;

    uint8 public constant ATTEMPT_RUNNING = 1;
    uint8 public constant ATTEMPT_FAILED = 2;
    uint8 public constant ATTEMPT_SUCCEEDED = 3;
    uint8 public constant ATTEMPT_STOPPED = 4;
    uint8 public constant ATTEMPT_ABANDONED = 5;

    // ------------------------------------------------------------------ reason bits (mirrored in src/lib/ledger/reasons.ts)
    uint256 public constant R_NO_TASK = 1 << 0;
    uint256 public constant R_NOT_OPEN = 1 << 1;
    uint256 public constant R_NOT_RUNNER = 1 << 2;
    uint256 public constant R_NOT_MANAGER = 1 << 3;
    uint256 public constant R_IN_FLIGHT = 1 << 4;
    uint256 public constant R_NO_BUDGET = 1 << 5;
    uint256 public constant R_NOT_RUNNING = 1 << 6;
    uint256 public constant R_BAD_STATUS = 1 << 7;
    uint256 public constant R_ZERO_RUNNER = 1 << 8;
    uint256 public constant R_BUDGET_RANGE = 1 << 9;
    uint256 public constant R_PRICE_HIGH = 1 << 10;
    uint256 public constant R_WRONG_VALUE = 1 << 11;
    uint256 public constant R_LABEL_LONG = 1 << 12;
    uint256 public constant R_TOO_SOON = 1 << 13;
    uint256 public constant R_EXPIRED = 1 << 14;
    uint256 public constant R_BAD_SIG = 1 << 15;
    uint256 public constant R_TOO_MANY = 1 << 16;
    uint256 public constant R_NOTHING_OWED = 1 << 17;

    // ------------------------------------------------------------------ storage
    struct Task {
        address manager;
        uint64 budgetMs;
        uint64 usedMs;
        uint32 attempts;
        uint32 finalAttempt; // attempt that produced the final output (0 = none)
        uint8 state;
        bool inFlight;
        address runner;
        uint64 openedAt;
        uint64 closedAt;
        uint128 priceWeiPerSecond;
        uint128 heldWei; // still held for this task
        bytes32 specHash;
    }

    struct Attempt {
        uint64 allowanceMs; // what was left when it started
        uint64 durationMs; // what counts (capped at the allowance)
        uint64 reportedMs; // what the runner reported
        uint64 startedAt;
        uint64 finishedAt;
        uint8 state;
        uint128 costWei;
        bytes32 scriptHash;
        bytes32 outputHash;
    }

    uint256 public taskCount;
    mapping(uint256 => Task) private _tasks;
    mapping(uint256 => mapping(uint32 => Attempt)) private _attempts;
    /// @notice ETH each account can withdraw (runner earnings and manager refunds).
    mapping(address => uint256) public owed;
    /// @notice Sum of every task's heldWei plus every owed balance. address(this).balance is never below it.
    uint256 public totalObligations;

    // EIP-712
    bytes32 public constant START_TYPEHASH =
        keccak256("Start(uint256 taskId,uint32 attempt,bytes32 scriptHash,uint64 deadline)");
    bytes32 public constant FINISH_TYPEHASH =
        keccak256("Finish(uint256 taskId,uint32 attempt,uint64 durationMs,uint8 status,bytes32 outputHash)");
    bytes32 private constant _DOMAIN_TYPEHASH =
        keccak256("EIP712Domain(string name,string version,uint256 chainId,address verifyingContract)");
    bytes32 private constant _NAME_HASH = keccak256("NoctiqRetryBudget");
    bytes32 private constant _VERSION_HASH = keccak256("1");
    uint256 private immutable _cachedChainId;
    bytes32 private immutable _cachedDomain;

    uint256 private _lock = 1;

    // ------------------------------------------------------------------ events
    event TaskOpened(
        uint256 indexed taskId,
        address indexed manager,
        address indexed runner,
        uint64 budgetMs,
        uint128 priceWeiPerSecond,
        uint128 heldWei,
        bytes32 specHash,
        string label
    );
    event RunnerChanged(uint256 indexed taskId, address indexed previousRunner, address indexed newRunner);
    event BudgetAdded(uint256 indexed taskId, uint64 addedMs, uint64 budgetMs, uint128 addedWei);
    event AttemptStarted(
        uint256 indexed taskId, uint32 indexed attempt, address indexed runner, uint64 allowanceMs, bytes32 scriptHash
    );
    event AttemptFinished(
        uint256 indexed taskId,
        uint32 indexed attempt,
        uint8 state,
        uint64 durationMs,
        uint64 reportedMs,
        uint128 costWei,
        bytes32 outputHash,
        uint64 remainingMs
    );
    event TaskEnded(uint256 indexed taskId, uint8 state, uint64 usedMs, uint32 finalAttempt, uint128 refundWei);
    event Withdrawn(address indexed account, uint256 amount);

    error Rejected(uint256 reasons);
    error TransferFailed();
    error Reentrancy();

    modifier nonReentrant() {
        if (_lock != 1) revert Reentrancy();
        _lock = 2;
        _;
        _lock = 1;
    }

    constructor() {
        _cachedChainId = block.chainid;
        _cachedDomain = _buildDomain();
    }

    // ================================================================== manager
    /// @notice Opens a task. Send exactly holdFor(budgetMs, priceWeiPerSecond) wei (0 when the price is 0).
    function openTask(
        address runner,
        uint64 budgetMs,
        uint128 priceWeiPerSecond,
        bytes32 specHash,
        string calldata label
    ) external payable returns (uint256 taskId) {
        uint256 r = checkOpen(runner, budgetMs, priceWeiPerSecond, msg.value, bytes(label).length);
        if (r != 0) revert Rejected(r);
        taskId = ++taskCount;
        Task storage t = _tasks[taskId];
        t.manager = msg.sender;
        t.runner = runner;
        t.budgetMs = budgetMs;
        t.priceWeiPerSecond = priceWeiPerSecond;
        t.heldWei = uint128(msg.value);
        t.specHash = specHash;
        t.state = TASK_OPEN;
        t.openedAt = uint64(block.timestamp);
        totalObligations += msg.value;
        emit TaskOpened(taskId, msg.sender, runner, budgetMs, priceWeiPerSecond, uint128(msg.value), specHash, label);
    }

    /// @notice Names a different runner. Only while the task is open and no attempt is running.
    function setRunner(uint256 taskId, address newRunner) external {
        uint256 r = checkManage(taskId, msg.sender);
        Task storage t = _tasks[taskId];
        if (t.inFlight) r |= R_IN_FLIGHT;
        if (newRunner == address(0)) r |= R_ZERO_RUNNER;
        if (r != 0) revert Rejected(r);
        emit RunnerChanged(taskId, t.runner, newRunner);
        t.runner = newRunner;
    }

    /// @notice Adds budget to an open task. Send exactly holdFor(addMs, price) wei.
    function addBudget(uint256 taskId, uint64 addMs) external payable {
        uint256 r = checkManage(taskId, msg.sender);
        Task storage t = _tasks[taskId];
        if (r == 0) {
            if (addMs == 0 || uint256(t.budgetMs) + addMs > MAX_BUDGET_MS) r |= R_BUDGET_RANGE;
            else if (msg.value != NoctiqAttemptMath.holdFor(addMs, t.priceWeiPerSecond)) r |= R_WRONG_VALUE;
        }
        if (r != 0) revert Rejected(r);
        t.budgetMs += addMs;
        t.heldWei += uint128(msg.value);
        totalObligations += msg.value;
        emit BudgetAdded(taskId, addMs, t.budgetMs, uint128(msg.value));
    }

    /// @notice Ends an open task and returns what is still held to the manager's balance. While an attempt is running
    ///         this is only possible once that attempt's allowance plus GRACE has passed; the attempt is then recorded as
    ///         abandoned (0 ms, 0 cost).
    function closeTask(uint256 taskId) external {
        uint256 r = checkClose(taskId, msg.sender);
        if (r != 0) revert Rejected(r);
        Task storage t = _tasks[taskId];
        if (t.inFlight) {
            Attempt storage a = _attempts[taskId][t.attempts];
            a.state = ATTEMPT_ABANDONED;
            a.finishedAt = uint64(block.timestamp);
            t.inFlight = false;
            emit AttemptFinished(taskId, t.attempts, ATTEMPT_ABANDONED, 0, 0, 0, bytes32(0), t.budgetMs - t.usedMs);
        }
        _end(taskId, t, TASK_CLOSED);
    }

    // ================================================================== runner
    /// @notice Starts the next attempt. Reserves everything that is left of the budget for it.
    /// @return attempt     the attempt number (1-based)
    /// @return allowanceMs milliseconds this attempt may run
    function startAttempt(uint256 taskId, bytes32 scriptHash) external returns (uint32 attempt, uint64 allowanceMs) {
        uint256 r = checkStart(taskId, msg.sender);
        if (r != 0) revert Rejected(r);
        return _start(taskId, scriptHash);
    }

    /// @notice Records how the running attempt ended. `status` is ATTEMPT_FAILED, ATTEMPT_SUCCEEDED or ATTEMPT_STOPPED.
    function finishAttempt(uint256 taskId, uint32 attempt, uint64 durationMs, uint8 status, bytes32 outputHash) external {
        uint256 r = checkFinish(taskId, msg.sender, attempt, status);
        if (r != 0) revert Rejected(r);
        _finish(taskId, attempt, durationMs, status, outputHash);
    }

    /// @notice startAttempt with the runner's EIP-712 signature; anyone may submit it.
    function startAttemptWithSig(uint256 taskId, uint32 attempt, bytes32 scriptHash, uint64 deadline, bytes calldata sig)
        external
        returns (uint32, uint64)
    {
        Task storage t = _tasks[taskId];
        address signer = _recover(
            keccak256(abi.encode(START_TYPEHASH, taskId, attempt, scriptHash, deadline)), sig
        );
        uint256 r = checkStart(taskId, signer);
        if (signer == address(0)) r |= R_BAD_SIG;
        if (block.timestamp > deadline) r |= R_EXPIRED;
        if (attempt != t.attempts + 1) r |= R_NOT_RUNNING;
        if (r != 0) revert Rejected(r);
        return _start(taskId, scriptHash);
    }

    /// @notice finishAttempt with the runner's EIP-712 signature; anyone may submit it.
    function finishAttemptWithSig(
        uint256 taskId,
        uint32 attempt,
        uint64 durationMs,
        uint8 status,
        bytes32 outputHash,
        bytes calldata sig
    ) external {
        address signer = _recover(
            keccak256(abi.encode(FINISH_TYPEHASH, taskId, attempt, durationMs, status, outputHash)), sig
        );
        uint256 r = checkFinish(taskId, signer, attempt, status);
        if (signer == address(0)) r |= R_BAD_SIG;
        if (r != 0) revert Rejected(r);
        _finish(taskId, attempt, durationMs, status, outputHash);
    }

    // ================================================================== money
    /// @notice Pays the caller's whole balance (runner earnings and/or manager refunds) to the caller.
    function withdraw() external nonReentrant returns (uint256 amount) {
        amount = owed[msg.sender];
        if (amount == 0) revert Rejected(R_NOTHING_OWED);
        owed[msg.sender] = 0;
        totalObligations -= amount;
        emit Withdrawn(msg.sender, amount);
        (bool ok,) = payable(msg.sender).call{value: amount}("");
        if (!ok) revert TransferFailed();
    }

    // ================================================================== views
    function getTask(uint256 taskId) external view returns (Task memory) {
        return _tasks[taskId];
    }

    function getAttempt(uint256 taskId, uint32 attempt) external view returns (Attempt memory) {
        return _attempts[taskId][attempt];
    }

    /// @notice Attempts `from` .. `from + count - 1` (1-based), clipped to what exists.
    function getAttempts(uint256 taskId, uint32 from, uint32 count) external view returns (Attempt[] memory list) {
        uint256 n = _tasks[taskId].attempts;
        uint256 first = from == 0 ? 1 : from;
        if (first > n || count == 0) return new Attempt[](0);
        uint256 last = first + count - 1;
        if (last > n) last = n;
        list = new Attempt[](last - first + 1);
        for (uint256 i = first; i <= last; i++) {
            list[i - first] = _attempts[taskId][uint32(i)];
        }
    }

    /// @notice Milliseconds not yet used or reserved. 0 while an attempt is running (it holds everything that was left).
    function remainingMs(uint256 taskId) public view returns (uint64) {
        Task storage t = _tasks[taskId];
        if (t.state != TASK_OPEN || t.inFlight) return 0;
        return t.budgetMs - t.usedMs;
    }

    function holdFor(uint64 budgetMs, uint128 priceWeiPerSecond) external pure returns (uint256) {
        return NoctiqAttemptMath.holdFor(budgetMs, priceWeiPerSecond);
    }

    function costOf(uint64 durationMs, uint128 priceWeiPerSecond) external pure returns (uint256) {
        return NoctiqAttemptMath.costOf(durationMs, priceWeiPerSecond);
    }

    function checkOpen(address runner, uint64 budgetMs, uint128 price, uint256 value, uint256 labelBytes)
        public
        pure
        returns (uint256 r)
    {
        if (runner == address(0)) r |= R_ZERO_RUNNER;
        if (budgetMs < MIN_BUDGET_MS || budgetMs > MAX_BUDGET_MS) r |= R_BUDGET_RANGE;
        if (price > MAX_PRICE_WEI_PER_SECOND) r |= R_PRICE_HIGH;
        else if (r & R_BUDGET_RANGE == 0 && value != NoctiqAttemptMath.holdFor(budgetMs, price)) r |= R_WRONG_VALUE;
        if (labelBytes > MAX_LABEL_BYTES) r |= R_LABEL_LONG;
    }

    function checkManage(uint256 taskId, address caller) public view returns (uint256 r) {
        Task storage t = _tasks[taskId];
        if (t.state == 0) return R_NO_TASK;
        if (t.manager != caller) r |= R_NOT_MANAGER;
        if (t.state != TASK_OPEN) r |= R_NOT_OPEN;
    }

    function checkClose(uint256 taskId, address caller) public view returns (uint256 r) {
        r = checkManage(taskId, caller);
        if (r & R_NO_TASK != 0) return r;
        Task storage t = _tasks[taskId];
        if (t.inFlight) {
            Attempt storage a = _attempts[taskId][t.attempts];
            uint256 staleAt = uint256(a.startedAt) + (uint256(a.allowanceMs) + 999) / 1000 + GRACE;
            if (block.timestamp < staleAt) r |= R_TOO_SOON;
        }
    }

    function checkStart(uint256 taskId, address caller) public view returns (uint256 r) {
        Task storage t = _tasks[taskId];
        if (t.state == 0) return R_NO_TASK;
        if (t.state != TASK_OPEN) r |= R_NOT_OPEN;
        if (caller != t.runner) r |= R_NOT_RUNNER;
        if (t.inFlight) r |= R_IN_FLIGHT;
        else if (t.usedMs >= t.budgetMs) r |= R_NO_BUDGET;
        if (t.attempts >= MAX_ATTEMPTS) r |= R_TOO_MANY;
    }

    function checkFinish(uint256 taskId, address caller, uint32 attempt, uint8 status) public view returns (uint256 r) {
        Task storage t = _tasks[taskId];
        if (t.state == 0) return R_NO_TASK;
        if (caller != t.runner) r |= R_NOT_RUNNER;
        if (!t.inFlight || attempt != t.attempts) r |= R_NOT_RUNNING;
        if (status != ATTEMPT_FAILED && status != ATTEMPT_SUCCEEDED && status != ATTEMPT_STOPPED) r |= R_BAD_STATUS;
    }

    function domainSeparator() public view returns (bytes32) {
        return block.chainid == _cachedChainId ? _cachedDomain : _buildDomain();
    }

    // ================================================================== internal
    function _start(uint256 taskId, bytes32 scriptHash) private returns (uint32 attempt, uint64 allowanceMs) {
        Task storage t = _tasks[taskId];
        attempt = ++t.attempts;
        allowanceMs = t.budgetMs - t.usedMs;
        t.inFlight = true;
        Attempt storage a = _attempts[taskId][attempt];
        a.allowanceMs = allowanceMs;
        a.startedAt = uint64(block.timestamp);
        a.state = ATTEMPT_RUNNING;
        a.scriptHash = scriptHash;
        emit AttemptStarted(taskId, attempt, t.runner, allowanceMs, scriptHash);
    }

    function _finish(uint256 taskId, uint32 attempt, uint64 reportedMs, uint8 status, bytes32 outputHash) private {
        Task storage t = _tasks[taskId];
        Attempt storage a = _attempts[taskId][attempt];
        (uint64 recorded, bool capped) = NoctiqAttemptMath.capDuration(reportedMs, a.allowanceMs);
        uint8 state = capped ? ATTEMPT_STOPPED : status;
        uint256 cost = NoctiqAttemptMath.costOf(recorded, t.priceWeiPerSecond);
        // Holds by construction (holdFor rounds up, costOf rounds down); kept as a hard stop.
        if (cost > t.heldWei) cost = t.heldWei;

        a.durationMs = recorded;
        a.reportedMs = reportedMs;
        a.finishedAt = uint64(block.timestamp);
        a.state = state;
        a.costWei = uint128(cost);
        a.outputHash = outputHash;
        t.usedMs += recorded;
        t.inFlight = false;
        if (cost > 0) {
            t.heldWei -= uint128(cost);
            owed[t.runner] += cost; // moves inside totalObligations, no change to the sum
        }
        uint64 left = t.budgetMs - t.usedMs;
        emit AttemptFinished(taskId, attempt, state, recorded, reportedMs, uint128(cost), outputHash, left);

        if (state == ATTEMPT_SUCCEEDED) {
            t.finalAttempt = attempt;
            _end(taskId, t, TASK_SUCCEEDED);
        } else if (capped || left == 0) {
            _end(taskId, t, TASK_EXHAUSTED);
        }
    }

    function _end(uint256 taskId, Task storage t, uint8 state) private {
        uint128 refund = t.heldWei;
        t.heldWei = 0;
        t.state = state;
        t.closedAt = uint64(block.timestamp);
        if (refund > 0) owed[t.manager] += refund;
        emit TaskEnded(taskId, state, t.usedMs, t.finalAttempt, refund);
    }

    function _buildDomain() private view returns (bytes32) {
        return keccak256(abi.encode(_DOMAIN_TYPEHASH, _NAME_HASH, _VERSION_HASH, block.chainid, address(this)));
    }

    /// @dev EOA signatures only (65 bytes, low s, v 27/28). Returns address(0) for anything else.
    function _recover(bytes32 structHash, bytes calldata sig) private view returns (address) {
        if (sig.length != 65) return address(0);
        bytes32 rr;
        bytes32 ss;
        uint8 v;
        assembly {
            rr := calldataload(sig.offset)
            ss := calldataload(add(sig.offset, 32))
            v := byte(0, calldataload(add(sig.offset, 64)))
        }
        if (uint256(ss) > 0x7FFFFFFFFFFFFFFFFFFFFFFFFFFFFFFF5D576E7357A4501DDFE92F46681B20A0) return address(0);
        if (v != 27 && v != 28) return address(0);
        bytes32 digest = keccak256(abi.encodePacked("\x19\x01", domainSeparator(), structHash));
        return ecrecover(digest, v, rr, ss);
    }
}
