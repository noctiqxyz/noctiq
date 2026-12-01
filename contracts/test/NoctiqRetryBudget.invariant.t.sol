// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {Test} from "forge-std/Test.sol";
import {NoctiqRetryBudget} from "../src/NoctiqRetryBudget.sol";

/// Drives random managers and runners through open / start / finish / add budget / set runner / close / withdraw.
contract Handler is Test {
    NoctiqRetryBudget public ledger;
    address[] public actors;
    uint256[] public ids;
    mapping(uint256 => uint256) public sumDurations;
    uint256 public withdrawn;
    uint256 public deposited;

    constructor(NoctiqRetryBudget l) {
        ledger = l;
        for (uint256 i = 0; i < 4; i++) {
            address a = makeAddr(string(abi.encodePacked("actor", vm.toString(i))));
            actors.push(a);
            vm.deal(a, 1e30);
        }
    }

    function _actor(uint256 seed) internal view returns (address) {
        return actors[seed % actors.length];
    }

    function idsLength() external view returns (uint256) {
        return ids.length;
    }

    function open(uint256 m, uint256 r, uint64 budget, uint128 price) external {
        budget = uint64(bound(budget, 100, 604_800_000));
        price = uint128(bound(price, 0, 1e15));
        uint256 hold = ledger.holdFor(budget, price);
        vm.prank(_actor(m));
        uint256 id = ledger.openTask{value: hold}(_actor(r), budget, price, bytes32(m), "h");
        ids.push(id);
        deposited += hold;
    }

    function start(uint256 i) external {
        if (ids.length == 0) return;
        uint256 id = ids[i % ids.length];
        NoctiqRetryBudget.Task memory t = ledger.getTask(id);
        if (ledger.checkStart(id, t.runner) != 0) return;
        vm.prank(t.runner);
        ledger.startAttempt(id, bytes32(i));
    }

    function finish(uint256 i, uint64 ms, uint8 status) external {
        if (ids.length == 0) return;
        uint256 id = ids[i % ids.length];
        NoctiqRetryBudget.Task memory t = ledger.getTask(id);
        status = uint8(bound(status, 2, 4));
        if (ledger.checkFinish(id, t.runner, t.attempts, status) != 0) return;
        ms = uint64(bound(ms, 0, 2 * uint256(t.budgetMs)));
        vm.prank(t.runner);
        ledger.finishAttempt(id, t.attempts, ms, status, bytes32(uint256(ms)));
        sumDurations[id] += ledger.getAttempt(id, t.attempts).durationMs;
    }

    function addBudget(uint256 i, uint64 add) external {
        if (ids.length == 0) return;
        uint256 id = ids[i % ids.length];
        NoctiqRetryBudget.Task memory t = ledger.getTask(id);
        add = uint64(bound(add, 1, 10_000_000));
        if (ledger.checkManage(id, t.manager) != 0 || uint256(t.budgetMs) + add > 604_800_000) return;
        uint256 v = ledger.holdFor(add, t.priceWeiPerSecond);
        vm.prank(t.manager);
        ledger.addBudget{value: v}(id, add);
        deposited += v;
    }

    function setRunner(uint256 i, uint256 r) external {
        if (ids.length == 0) return;
        uint256 id = ids[i % ids.length];
        NoctiqRetryBudget.Task memory t = ledger.getTask(id);
        if (ledger.checkManage(id, t.manager) != 0 || t.inFlight) return;
        vm.prank(t.manager);
        ledger.setRunner(id, _actor(r));
    }

    function close(uint256 i, uint32 wait) external {
        if (ids.length == 0) return;
        uint256 id = ids[i % ids.length];
        vm.warp(block.timestamp + bound(wait, 0, 8 days));
        NoctiqRetryBudget.Task memory t = ledger.getTask(id);
        if (ledger.checkClose(id, t.manager) != 0) return;
        vm.prank(t.manager);
        ledger.closeTask(id);
    }

    function withdraw(uint256 a) external {
        address who = _actor(a);
        uint256 amt = ledger.owed(who);
        if (amt == 0) return;
        vm.prank(who);
        ledger.withdraw();
        withdrawn += amt;
    }

    /// A stranger tries every privileged call; all must fail.
    function stranger(uint256 i) external {
        if (ids.length == 0) return;
        uint256 id = ids[i % ids.length];
        address s = address(0xBAD);
        vm.startPrank(s);
        try ledger.startAttempt(id, 0) {
            revert("stranger started");
        } catch {}
        try ledger.finishAttempt(id, ledger.getTask(id).attempts, 1, 2, 0) {
            revert("stranger finished");
        } catch {}
        try ledger.closeTask(id) {
            revert("stranger closed");
        } catch {}
        try ledger.setRunner(id, s) {
            revert("stranger set runner");
        } catch {}
        vm.stopPrank();
    }
}

contract NoctiqRetryBudgetInvariant is Test {
    NoctiqRetryBudget ledger;
    Handler h;

    function setUp() public {
        ledger = new NoctiqRetryBudget();
        h = new Handler(ledger);
        targetContract(address(h));
    }

    /// Escrow: the contract always holds at least every task's hold plus every withdrawable balance, and the books add up.
    function invariant_BalanceCoversObligations() public view {
        assertGe(address(ledger).balance, ledger.totalObligations());
        assertEq(address(ledger).balance, h.deposited() - h.withdrawn());
        uint256 sumHeld;
        for (uint256 i = 0; i < h.idsLength(); i++) sumHeld += ledger.getTask(h.ids(i)).heldWei;
        uint256 sumOwed;
        for (uint256 i = 0; i < 4; i++) sumOwed += ledger.owed(h.actors(i));
        assertEq(sumHeld + sumOwed, ledger.totalObligations());
    }

    /// Budget: used never exceeds the budget, equals the sum of recorded attempts, and ended tasks hold nothing.
    function invariant_BudgetNeverOverrun() public view {
        for (uint256 i = 0; i < h.idsLength(); i++) {
            uint256 id = h.ids(i);
            NoctiqRetryBudget.Task memory t = ledger.getTask(id);
            assertLe(t.usedMs, t.budgetMs);
            assertEq(t.usedMs, h.sumDurations(id));
            if (t.state != 1) {
                assertEq(t.heldWei, 0);
                assertFalse(t.inFlight);
            }
            if (t.state == 2) assertGt(t.finalAttempt, 0);
            if (t.inFlight) assertEq(ledger.getAttempt(id, t.attempts).state, 1);
        }
    }
}
