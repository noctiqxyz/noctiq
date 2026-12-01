// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {Test} from "forge-std/Test.sol";
import {NoctiqRetryBudget} from "../src/NoctiqRetryBudget.sol";
import {NoctiqAttemptMath} from "../src/NoctiqAttemptMath.sol";

/// Receives ETH and tries to withdraw again from inside the transfer.
contract ReentrantReceiver {
    NoctiqRetryBudget public ledger;
    bool public tried;
    bool public reentered;

    constructor(NoctiqRetryBudget l) {
        ledger = l;
    }

    function open(uint64 budgetMs, uint128 price) external payable returns (uint256) {
        return ledger.openTask{value: msg.value}(address(this), budgetMs, price, bytes32("spec"), "reentrant");
    }

    function run(uint256 id, uint64 ms) external {
        (uint32 n,) = ledger.startAttempt(id, bytes32("s"));
        ledger.finishAttempt(id, n, ms, 3, bytes32("o"));
    }

    function pull() external {
        ledger.withdraw();
    }

    receive() external payable {
        if (!tried) {
            tried = true;
            try ledger.withdraw() {
                reentered = true;
            } catch {}
        }
    }
}

/// Refuses every ETH transfer.
contract RefusingReceiver {
    NoctiqRetryBudget public ledger;

    constructor(NoctiqRetryBudget l) {
        ledger = l;
    }

    function open(uint64 budgetMs, uint128 price) external payable returns (uint256) {
        return ledger.openTask{value: msg.value}(address(0xBEEF), budgetMs, price, bytes32(0), "");
    }

    function close(uint256 id) external {
        ledger.closeTask(id);
    }

    function pull() external {
        ledger.withdraw();
    }
}

contract ForceSend {
    constructor(address to) payable {
        selfdestruct(payable(to));
    }
}

contract NoctiqRetryBudgetTest is Test {
    NoctiqRetryBudget ledger;
    address manager = makeAddr("manager");
    uint256 runnerKey = 0xA11CE;
    address runner;
    address stranger = makeAddr("stranger");

    uint256 constant R_NO_TASK = 1 << 0;
    uint256 constant R_NOT_OPEN = 1 << 1;
    uint256 constant R_NOT_RUNNER = 1 << 2;
    uint256 constant R_NOT_MANAGER = 1 << 3;
    uint256 constant R_IN_FLIGHT = 1 << 4;
    uint256 constant R_NO_BUDGET = 1 << 5;
    uint256 constant R_NOT_RUNNING = 1 << 6;
    uint256 constant R_BAD_STATUS = 1 << 7;
    uint256 constant R_ZERO_RUNNER = 1 << 8;
    uint256 constant R_BUDGET_RANGE = 1 << 9;
    uint256 constant R_PRICE_HIGH = 1 << 10;
    uint256 constant R_WRONG_VALUE = 1 << 11;
    uint256 constant R_LABEL_LONG = 1 << 12;
    uint256 constant R_TOO_SOON = 1 << 13;
    uint256 constant R_EXPIRED = 1 << 14;
    uint256 constant R_BAD_SIG = 1 << 15;
    uint256 constant R_TOO_MANY = 1 << 16;
    uint256 constant R_NOTHING_OWED = 1 << 17;
    uint8 constant FAILED = 2;
    uint8 constant SUCCEEDED = 3;
    uint8 constant STOPPED = 4;

    function setUp() public {
        vm.warp(1_764_547_200);
        ledger = new NoctiqRetryBudget();
        runner = vm.addr(runnerKey);
        vm.deal(manager, 100 ether);
        vm.deal(stranger, 10 ether);
    }

    function _open(uint64 budgetMs, uint128 price) internal returns (uint256 id) {
        uint256 hold = ledger.holdFor(budgetMs, price);
        vm.deal(manager, manager.balance + hold);
        vm.prank(manager);
        id = ledger.openTask{value: hold}(runner, budgetMs, price, keccak256("csv-v1"), "csv cleanup");
    }

    function _attempt(uint256 id, uint64 ms, uint8 status) internal returns (uint32 n, uint64 allowance) {
        vm.prank(runner);
        (n, allowance) = ledger.startAttempt(id, keccak256("script"));
        vm.prank(runner);
        ledger.finishAttempt(id, n, ms, status, keccak256(abi.encode(n)));
    }

    // ------------------------------------------------------------------ the order's example
    function test_SharedBudget_60s_25_20_then15() public {
        uint256 id = _open(60_000, 0);
        (, uint64 a1) = _attempt(id, 25_000, FAILED);
        assertEq(a1, 60_000);
        (, uint64 a2) = _attempt(id, 20_000, FAILED);
        assertEq(a2, 35_000);
        vm.prank(runner);
        (uint32 n3, uint64 a3) = ledger.startAttempt(id, keccak256("script"));
        assertEq(n3, 3);
        assertEq(a3, 15_000, "third attempt only gets what is left");
        // the runner reports more than allowed: capped and the task ends
        vm.prank(runner);
        ledger.finishAttempt(id, 3, 40_000, SUCCEEDED, bytes32("x"));
        NoctiqRetryBudget.Task memory t = ledger.getTask(id);
        assertEq(t.usedMs, 60_000);
        assertEq(t.state, ledger.TASK_EXHAUSTED());
        NoctiqRetryBudget.Attempt memory a = ledger.getAttempt(id, 3);
        assertEq(a.durationMs, 15_000);
        assertEq(a.reportedMs, 40_000);
        assertEq(a.state, STOPPED, "capped attempt is recorded as stopped, not succeeded");
        assertEq(ledger.remainingMs(id), 0);
        vm.prank(runner);
        vm.expectRevert(abi.encodeWithSelector(NoctiqRetryBudget.Rejected.selector, R_NOT_OPEN | R_NO_BUDGET));
        ledger.startAttempt(id, bytes32(0));
    }

    function test_SuccessEndsTaskAndRefundsRest() public {
        uint128 price = 1e12; // wei per second
        uint256 id = _open(60_000, price);
        assertEq(address(ledger).balance, 60_000 * uint256(price) / 1000);
        _attempt(id, 2_500, FAILED);
        _attempt(id, 1_234, SUCCEEDED);
        NoctiqRetryBudget.Task memory t = ledger.getTask(id);
        assertEq(t.state, ledger.TASK_SUCCEEDED());
        assertEq(t.finalAttempt, 2);
        uint256 paid = (uint256(2_500) * price) / 1000 + (uint256(1_234) * price) / 1000;
        assertEq(ledger.owed(runner), paid);
        assertEq(ledger.owed(manager), 60_000 * uint256(price) / 1000 - paid);
        assertEq(ledger.totalObligations(), address(ledger).balance);
        uint256 before = runner.balance;
        vm.prank(runner);
        ledger.withdraw();
        assertEq(runner.balance - before, paid);
        vm.prank(manager);
        ledger.withdraw();
        assertEq(address(ledger).balance, 0);
        assertEq(ledger.totalObligations(), 0);
    }

    function test_FailedAttemptCostsStayVisible() public {
        uint256 id = _open(10_000, 1e9);
        _attempt(id, 3_000, FAILED);
        _attempt(id, 2_000, FAILED);
        _attempt(id, 1_000, SUCCEEDED);
        NoctiqRetryBudget.Attempt[] memory list = ledger.getAttempts(id, 1, 10);
        assertEq(list.length, 3);
        assertEq(list[0].costWei, 3_000 * 1e9 / 1000);
        assertEq(list[1].state, FAILED);
        assertEq(list[2].state, SUCCEEDED);
        assertEq(ledger.getAttempts(id, 2, 1).length, 1);
        assertEq(ledger.getAttempts(id, 4, 1).length, 0);
        assertEq(ledger.getAttempts(id, 0, type(uint32).max).length, 3);
    }

    function test_StoppedAtExactAllowanceExhausts() public {
        uint256 id = _open(5_000, 0);
        _attempt(id, 5_000, STOPPED);
        assertEq(ledger.getTask(id).state, ledger.TASK_EXHAUSTED());
    }

    // ------------------------------------------------------------------ opening rules
    function test_OpenRejections() public {
        vm.startPrank(manager);
        vm.expectRevert(abi.encodeWithSelector(NoctiqRetryBudget.Rejected.selector, R_ZERO_RUNNER));
        ledger.openTask(address(0), 1000, 0, 0, "");
        vm.expectRevert(abi.encodeWithSelector(NoctiqRetryBudget.Rejected.selector, R_BUDGET_RANGE));
        ledger.openTask(runner, 99, 0, 0, "");
        vm.expectRevert(abi.encodeWithSelector(NoctiqRetryBudget.Rejected.selector, R_BUDGET_RANGE));
        ledger.openTask(runner, 604_800_001, 0, 0, "");
        vm.expectRevert(abi.encodeWithSelector(NoctiqRetryBudget.Rejected.selector, R_PRICE_HIGH));
        ledger.openTask(runner, 1000, 1 ether + 1, 0, "");
        vm.expectRevert(abi.encodeWithSelector(NoctiqRetryBudget.Rejected.selector, R_WRONG_VALUE));
        ledger.openTask{value: 1}(runner, 1000, 0, 0, "");
        vm.expectRevert(abi.encodeWithSelector(NoctiqRetryBudget.Rejected.selector, R_WRONG_VALUE));
        ledger.openTask{value: 999}(runner, 1000, 1000, 0, "");
        vm.expectRevert(abi.encodeWithSelector(NoctiqRetryBudget.Rejected.selector, R_LABEL_LONG));
        ledger.openTask(runner, 1000, 0, 0, string(new bytes(65)));
        vm.stopPrank();
        assertEq(ledger.taskCount(), 0);
        assertEq(ledger.checkOpen(runner, 1000, 0, 0, 64), 0);
    }

    function test_HoldRoundsUp() public view {
        assertEq(ledger.holdFor(1, 1), 1); // 0.001 wei rounds up to 1
        assertEq(ledger.holdFor(1000, 7), 7);
        assertEq(ledger.holdFor(1001, 7), 8);
        assertEq(ledger.holdFor(0, 7), 0);
        assertEq(ledger.costOf(1001, 7), 7);
    }

    // ------------------------------------------------------------------ who may do what
    function test_OnlyRunnerReports() public {
        uint256 id = _open(10_000, 0);
        vm.prank(manager);
        vm.expectRevert(abi.encodeWithSelector(NoctiqRetryBudget.Rejected.selector, R_NOT_RUNNER));
        ledger.startAttempt(id, 0);
        vm.prank(stranger);
        vm.expectRevert(abi.encodeWithSelector(NoctiqRetryBudget.Rejected.selector, R_NOT_RUNNER));
        ledger.startAttempt(id, 0);
        vm.prank(runner);
        ledger.startAttempt(id, 0);
        vm.prank(stranger);
        vm.expectRevert(abi.encodeWithSelector(NoctiqRetryBudget.Rejected.selector, R_NOT_RUNNER));
        ledger.finishAttempt(id, 1, 1, FAILED, 0);
        vm.prank(manager);
        vm.expectRevert(abi.encodeWithSelector(NoctiqRetryBudget.Rejected.selector, R_NOT_RUNNER));
        ledger.finishAttempt(id, 1, 1, FAILED, 0);
    }

    function test_OneAttemptAtATime() public {
        uint256 id = _open(10_000, 0);
        vm.prank(runner);
        ledger.startAttempt(id, 0);
        assertEq(ledger.remainingMs(id), 0, "running attempt holds what is left");
        vm.prank(runner);
        vm.expectRevert(abi.encodeWithSelector(NoctiqRetryBudget.Rejected.selector, R_IN_FLIGHT));
        ledger.startAttempt(id, 0);
    }

    function test_FinishWrongAttemptOrStatus() public {
        uint256 id = _open(10_000, 0);
        vm.prank(runner);
        vm.expectRevert(abi.encodeWithSelector(NoctiqRetryBudget.Rejected.selector, R_NOT_RUNNING));
        ledger.finishAttempt(id, 1, 1, FAILED, 0);
        vm.prank(runner);
        ledger.startAttempt(id, 0);
        vm.prank(runner);
        vm.expectRevert(abi.encodeWithSelector(NoctiqRetryBudget.Rejected.selector, R_NOT_RUNNING));
        ledger.finishAttempt(id, 2, 1, FAILED, 0);
        for (uint8 s = 0; s < 8; s++) {
            if (s == FAILED || s == SUCCEEDED || s == STOPPED) continue;
            vm.prank(runner);
            vm.expectRevert(abi.encodeWithSelector(NoctiqRetryBudget.Rejected.selector, R_BAD_STATUS));
            ledger.finishAttempt(id, 1, 1, s, 0);
        }
        vm.prank(runner);
        ledger.finishAttempt(id, 1, 1, FAILED, 0);
        vm.prank(runner);
        vm.expectRevert(abi.encodeWithSelector(NoctiqRetryBudget.Rejected.selector, R_NOT_RUNNING));
        ledger.finishAttempt(id, 1, 1, FAILED, 0); // no second report for the same attempt
    }

    function test_ManagerPowers() public {
        uint256 id = _open(10_000, 1e9);
        address other = makeAddr("other");
        vm.prank(stranger);
        vm.expectRevert(abi.encodeWithSelector(NoctiqRetryBudget.Rejected.selector, R_NOT_MANAGER));
        ledger.setRunner(id, other);
        vm.prank(runner);
        vm.expectRevert(abi.encodeWithSelector(NoctiqRetryBudget.Rejected.selector, R_NOT_MANAGER));
        ledger.closeTask(id);
        vm.prank(stranger);
        vm.expectRevert(abi.encodeWithSelector(NoctiqRetryBudget.Rejected.selector, R_NOT_MANAGER));
        ledger.addBudget{value: 1e9}(id, 1000);

        // add budget: exact value only
        vm.prank(manager);
        vm.expectRevert(abi.encodeWithSelector(NoctiqRetryBudget.Rejected.selector, R_WRONG_VALUE));
        ledger.addBudget{value: 1}(id, 1000);
        vm.prank(manager);
        ledger.addBudget{value: 1e9}(id, 1000);
        assertEq(ledger.getTask(id).budgetMs, 11_000);

        // the runner cannot be swapped while an attempt runs
        vm.prank(runner);
        ledger.startAttempt(id, 0);
        vm.prank(manager);
        vm.expectRevert(abi.encodeWithSelector(NoctiqRetryBudget.Rejected.selector, R_IN_FLIGHT));
        ledger.setRunner(id, other);
        // and the task cannot be closed under it before allowance + grace
        vm.prank(manager);
        vm.expectRevert(abi.encodeWithSelector(NoctiqRetryBudget.Rejected.selector, R_TOO_SOON));
        ledger.closeTask(id);
        vm.warp(block.timestamp + 11 + 1 hours - 1);
        vm.prank(manager);
        vm.expectRevert(abi.encodeWithSelector(NoctiqRetryBudget.Rejected.selector, R_TOO_SOON));
        ledger.closeTask(id);
        vm.warp(block.timestamp + 1);
        vm.prank(manager);
        ledger.closeTask(id);
        NoctiqRetryBudget.Attempt memory a = ledger.getAttempt(id, 1);
        assertEq(a.state, ledger.ATTEMPT_ABANDONED());
        assertEq(a.costWei, 0);
        assertEq(ledger.owed(manager), 11_000 * uint256(1e9) / 1000);
        // a late report after the close is refused
        vm.prank(runner);
        vm.expectRevert(abi.encodeWithSelector(NoctiqRetryBudget.Rejected.selector, R_NOT_RUNNING));
        ledger.finishAttempt(id, 1, 5, FAILED, 0);
    }

    function test_RunnerKeepsEarningsAfterManagerCloses() public {
        uint256 id = _open(10_000, 1e9);
        _attempt(id, 4_000, FAILED);
        vm.prank(manager);
        ledger.closeTask(id);
        assertEq(ledger.owed(runner), 4_000 * uint256(1e9) / 1000);
        assertEq(ledger.owed(manager), 6_000 * uint256(1e9) / 1000);
    }

    function test_SetRunnerThenOldRunnerLocksOut() public {
        uint256 id = _open(10_000, 0);
        address other = makeAddr("other");
        vm.prank(manager);
        ledger.setRunner(id, other);
        vm.prank(runner);
        vm.expectRevert(abi.encodeWithSelector(NoctiqRetryBudget.Rejected.selector, R_NOT_RUNNER));
        ledger.startAttempt(id, 0);
        vm.prank(other);
        ledger.startAttempt(id, 0);
    }

    function test_EndedTaskIsFinal() public {
        uint256 id = _open(10_000, 0);
        _attempt(id, 1, SUCCEEDED);
        vm.prank(manager);
        vm.expectRevert(abi.encodeWithSelector(NoctiqRetryBudget.Rejected.selector, R_NOT_OPEN));
        ledger.closeTask(id);
        vm.prank(manager);
        vm.expectRevert(abi.encodeWithSelector(NoctiqRetryBudget.Rejected.selector, R_NOT_OPEN));
        ledger.addBudget(id, 1000);
        vm.expectRevert(abi.encodeWithSelector(NoctiqRetryBudget.Rejected.selector, R_NO_TASK));
        ledger.startAttempt(99, 0);
        assertEq(ledger.checkStart(99, runner), R_NO_TASK);
    }

    function test_AttemptCap() public {
        uint256 id = _open(604_800_000, 0);
        for (uint256 i = 0; i < 1000; i++) {
            _attempt(id, 0, FAILED);
        }
        vm.prank(runner);
        vm.expectRevert(abi.encodeWithSelector(NoctiqRetryBudget.Rejected.selector, R_TOO_MANY));
        ledger.startAttempt(id, 0);
    }

    // ------------------------------------------------------------------ signatures
    function _sign(uint256 key, bytes32 structHash) internal view returns (bytes memory) {
        bytes32 digest = keccak256(abi.encodePacked("\x19\x01", ledger.domainSeparator(), structHash));
        (uint8 v, bytes32 r, bytes32 s) = vm.sign(key, digest);
        return abi.encodePacked(r, s, v);
    }

    function _startHash(uint256 id, uint32 n, bytes32 sh, uint64 deadline) internal view returns (bytes32) {
        return keccak256(abi.encode(ledger.START_TYPEHASH(), id, n, sh, deadline));
    }

    function _finishHash(uint256 id, uint32 n, uint64 ms, uint8 st, bytes32 oh) internal view returns (bytes32) {
        return keccak256(abi.encode(ledger.FINISH_TYPEHASH(), id, n, ms, st, oh));
    }

    function test_SignedReportsByAnyone() public {
        uint256 id = _open(10_000, 1e9);
        uint64 deadline = uint64(block.timestamp + 60);
        bytes memory s1 = _sign(runnerKey, _startHash(id, 1, bytes32("sh"), deadline));
        vm.prank(stranger);
        (uint32 n, uint64 allowance) = ledger.startAttemptWithSig(id, 1, bytes32("sh"), deadline, s1);
        assertEq(n, 1);
        assertEq(allowance, 10_000);
        // replaying the same start signature fails (attempt 1 already exists)
        vm.expectRevert(abi.encodeWithSelector(NoctiqRetryBudget.Rejected.selector, R_IN_FLIGHT | R_NOT_RUNNING));
        ledger.startAttemptWithSig(id, 1, bytes32("sh"), deadline, s1);

        bytes memory f1 = _sign(runnerKey, _finishHash(id, 1, 1500, FAILED, bytes32("out")));
        // tampering with any field changes the signer
        vm.expectRevert();
        ledger.finishAttemptWithSig(id, 1, 1, FAILED, bytes32("out"), f1);
        ledger.finishAttemptWithSig(id, 1, 1500, FAILED, bytes32("out"), f1);
        assertEq(ledger.getAttempt(id, 1).durationMs, 1500);
        // replaying the finish fails
        vm.expectRevert(abi.encodeWithSelector(NoctiqRetryBudget.Rejected.selector, R_NOT_RUNNING));
        ledger.finishAttemptWithSig(id, 1, 1500, FAILED, bytes32("out"), f1);
    }

    function test_SignatureRejections() public {
        uint256 id = _open(10_000, 0);
        uint64 deadline = uint64(block.timestamp + 60);
        // stranger's key
        bytes memory bad = _sign(0xB0B, _startHash(id, 1, 0, deadline));
        vm.expectRevert(abi.encodeWithSelector(NoctiqRetryBudget.Rejected.selector, R_NOT_RUNNER));
        ledger.startAttemptWithSig(id, 1, 0, deadline, bad);
        // expired
        bytes memory late = _sign(runnerKey, _startHash(id, 1, 0, uint64(block.timestamp - 1)));
        vm.expectRevert(abi.encodeWithSelector(NoctiqRetryBudget.Rejected.selector, R_EXPIRED));
        ledger.startAttemptWithSig(id, 1, 0, uint64(block.timestamp - 1), late);
        // wrong attempt number
        bytes memory skip = _sign(runnerKey, _startHash(id, 2, 0, deadline));
        vm.expectRevert(abi.encodeWithSelector(NoctiqRetryBudget.Rejected.selector, R_NOT_RUNNING));
        ledger.startAttemptWithSig(id, 2, 0, deadline, skip);
        // short / garbage signatures
        vm.expectRevert(abi.encodeWithSelector(NoctiqRetryBudget.Rejected.selector, R_NOT_RUNNER | R_BAD_SIG));
        ledger.startAttemptWithSig(id, 1, 0, deadline, hex"1234");
        ledger.startAttemptWithSig(id, 1, 0, deadline, _sign(runnerKey, _startHash(id, 1, 0, deadline)));
    }

    function test_HighSTwinRejected() public {
        uint256 id = _open(10_000, 0);
        uint64 deadline = uint64(block.timestamp + 60);
        bytes memory good = _sign(runnerKey, _startHash(id, 1, 0, deadline));
        bytes32 rr;
        bytes32 ss;
        uint8 vv;
        assembly {
            rr := mload(add(good, 32))
            ss := mload(add(good, 64))
            vv := byte(0, mload(add(good, 96)))
        }
        bytes32 highS = bytes32(uint256(0xFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFEBAAEDCE6AF48A03BBFD25E8CD0364141) - uint256(ss));
        bytes memory twin = abi.encodePacked(rr, highS, vv == 27 ? uint8(28) : uint8(27));
        vm.expectRevert(abi.encodeWithSelector(NoctiqRetryBudget.Rejected.selector, R_NOT_RUNNER | R_BAD_SIG));
        ledger.startAttemptWithSig(id, 1, 0, deadline, twin);
        ledger.startAttemptWithSig(id, 1, 0, deadline, good);
    }

    function test_OtherDeploymentSignatureUseless() public {
        uint256 id = _open(10_000, 0);
        uint64 deadline = uint64(block.timestamp + 60);
        NoctiqRetryBudget other = new NoctiqRetryBudget();
        bytes32 digest = keccak256(abi.encodePacked("\x19\x01", other.domainSeparator(), _startHash(id, 1, 0, deadline)));
        (uint8 v2, bytes32 r2, bytes32 s2) = vm.sign(runnerKey, digest);
        vm.expectRevert(abi.encodeWithSelector(NoctiqRetryBudget.Rejected.selector, R_NOT_RUNNER));
        ledger.startAttemptWithSig(id, 1, 0, deadline, abi.encodePacked(r2, s2, v2));
    }

    function test_ReasonBitsMatchContract() public view {
        assertEq(R_NO_TASK, ledger.R_NO_TASK());
        assertEq(R_NOT_OPEN, ledger.R_NOT_OPEN());
        assertEq(R_NOT_RUNNER, ledger.R_NOT_RUNNER());
        assertEq(R_NOT_MANAGER, ledger.R_NOT_MANAGER());
        assertEq(R_IN_FLIGHT, ledger.R_IN_FLIGHT());
        assertEq(R_NO_BUDGET, ledger.R_NO_BUDGET());
        assertEq(R_NOT_RUNNING, ledger.R_NOT_RUNNING());
        assertEq(R_BAD_STATUS, ledger.R_BAD_STATUS());
        assertEq(R_ZERO_RUNNER, ledger.R_ZERO_RUNNER());
        assertEq(R_BUDGET_RANGE, ledger.R_BUDGET_RANGE());
        assertEq(R_PRICE_HIGH, ledger.R_PRICE_HIGH());
        assertEq(R_WRONG_VALUE, ledger.R_WRONG_VALUE());
        assertEq(R_LABEL_LONG, ledger.R_LABEL_LONG());
        assertEq(R_TOO_SOON, ledger.R_TOO_SOON());
        assertEq(R_EXPIRED, ledger.R_EXPIRED());
        assertEq(R_BAD_SIG, ledger.R_BAD_SIG());
        assertEq(R_TOO_MANY, ledger.R_TOO_MANY());
        assertEq(R_NOTHING_OWED, ledger.R_NOTHING_OWED());
    }

    function test_DomainFollowsChainId() public {
        bytes32 d1 = ledger.domainSeparator();
        vm.chainId(4663);
        assertTrue(ledger.domainSeparator() != d1);
    }

    // ------------------------------------------------------------------ money edges
    function test_ReentrantWithdrawGetsNothingExtra() public {
        ReentrantReceiver rr = new ReentrantReceiver(ledger);
        vm.deal(address(rr), 0);
        uint256 id = rr.open{value: ledger.holdFor(10_000, 1e12)}(10_000, 1e12);
        rr.run(id, 2_000);
        uint256 owedBefore = ledger.owed(address(rr));
        assertEq(owedBefore, 10_000 * uint256(1e12) / 1000); // runner earnings + manager refund, same account
        rr.pull();
        assertTrue(rr.tried());
        assertFalse(rr.reentered());
        assertEq(address(rr).balance, owedBefore);
        assertEq(address(ledger).balance, 0);
    }

    function test_RefusingReceiverKeepsBalance() public {
        RefusingReceiver bad = new RefusingReceiver(ledger);
        uint256 id = bad.open{value: ledger.holdFor(1000, 1e9)}(1000, 1e9);
        bad.close(id);
        assertEq(ledger.owed(address(bad)), 1e9);
        vm.expectRevert(NoctiqRetryBudget.TransferFailed.selector);
        bad.pull();
        assertEq(ledger.owed(address(bad)), 1e9, "balance stays claimable");
    }

    function test_NothingToWithdraw() public {
        vm.prank(stranger);
        vm.expectRevert(abi.encodeWithSelector(NoctiqRetryBudget.Rejected.selector, R_NOTHING_OWED));
        ledger.withdraw();
    }

    function test_ForcedEthDoesNotBreakAccounting() public {
        uint256 id = _open(10_000, 1e9);
        new ForceSend{value: 1 ether}(address(ledger));
        assertGt(address(ledger).balance, ledger.totalObligations());
        _attempt(id, 10_000, STOPPED);
        vm.prank(runner);
        ledger.withdraw();
        assertEq(ledger.totalObligations(), 0);
    }

    function test_NoPlainEthTransfers() public {
        vm.prank(stranger);
        (bool ok,) = address(ledger).call{value: 1}("");
        assertFalse(ok);
    }

    // ------------------------------------------------------------------ fuzz
    function testFuzz_CostNeverExceedsHold(uint64 budgetMs, uint128 price, uint64[6] memory runs) public {
        budgetMs = uint64(bound(budgetMs, 100, 604_800_000));
        price = uint128(bound(price, 0, 1 ether));
        uint256 id = _open(budgetMs, price);
        uint256 held = ledger.holdFor(budgetMs, price);
        uint256 paid;
        for (uint256 i = 0; i < runs.length; i++) {
            if (ledger.getTask(id).state != 1) break;
            uint64 ms = uint64(bound(runs[i], 0, uint256(budgetMs) * 2));
            _attempt(id, ms, FAILED);
            paid += ledger.getAttempt(id, uint32(i + 1)).costWei;
        }
        NoctiqRetryBudget.Task memory t = ledger.getTask(id);
        assertLe(t.usedMs, t.budgetMs);
        assertLe(paid, held);
        assertEq(ledger.owed(runner), paid);
        assertEq(paid + t.heldWei + ledger.owed(manager), held);
        assertEq(address(ledger).balance, ledger.totalObligations());
    }

    function testFuzz_CapDuration(uint64 reported, uint64 allowance) public pure {
        (uint64 rec, bool capped) = NoctiqAttemptMath.capDuration(reported, allowance);
        assertLe(rec, allowance);
        assertEq(capped, reported > allowance);
        if (!capped) assertEq(rec, reported);
    }

    function testFuzz_HoldCoversCosts(uint64 budgetMs, uint128 price, uint64 split) public pure {
        budgetMs = uint64(bound(budgetMs, 1, 604_800_000));
        price = uint128(bound(price, 0, 1 ether));
        split = uint64(bound(split, 0, budgetMs));
        uint256 a = NoctiqAttemptMath.costOf(split, price);
        uint256 b = NoctiqAttemptMath.costOf(budgetMs - split, price);
        assertLe(a + b, NoctiqAttemptMath.holdFor(budgetMs, price));
        assertLe(NoctiqAttemptMath.holdFor(budgetMs, price) - NoctiqAttemptMath.costOf(budgetMs, price), 1);
    }
}
