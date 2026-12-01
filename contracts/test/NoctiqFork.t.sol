// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {Test} from "forge-std/Test.sol";
import {NoctiqRetryBudget} from "../src/NoctiqRetryBudget.sol";

/// Runs against a Robinhood Chain fork when FORK_URL is given (skipped otherwise):
///   forge test --match-contract Fork --fork-url <rpc> --evm-version cancun
contract NoctiqForkTest is Test {
    function _onRobinhood() internal view returns (bool) {
        return block.chainid == 4663;
    }

    function test_Fork_DeployAndRunOnRobinhoodChain() public {
        if (!_onRobinhood()) return;
        assertGt(block.number, 0);
        uint256 g0 = gasleft();
        NoctiqRetryBudget ledger = new NoctiqRetryBudget();
        uint256 deployGas = g0 - gasleft();
        emit log_named_uint("deploy gas (in-test)", deployGas);
        assertLt(address(ledger).code.length, 24_576);

        address manager = makeAddr("m");
        address runner = makeAddr("r");
        vm.deal(manager, 1 ether);
        uint128 price = 1e10; // 0.00000001 ETH per second
        uint256 hold = ledger.holdFor(60_000, price);
        vm.prank(manager);
        uint256 id = ledger.openTask{value: hold}(runner, 60_000, price, keccak256("csv"), "fork run");
        vm.prank(runner);
        ledger.startAttempt(id, keccak256("v1"));
        vm.prank(runner);
        ledger.finishAttempt(id, 1, 25_000, 2, keccak256("traceback"));
        vm.prank(runner);
        ledger.startAttempt(id, keccak256("v2"));
        vm.prank(runner);
        ledger.finishAttempt(id, 2, 20_000, 2, keccak256("traceback 2"));
        vm.prank(runner);
        (, uint64 allowance) = ledger.startAttempt(id, keccak256("v3"));
        assertEq(allowance, 15_000);
        vm.prank(runner);
        ledger.finishAttempt(id, 3, 9_000, 3, keccak256("ok"));
        NoctiqRetryBudget.Task memory t = ledger.getTask(id);
        assertEq(t.state, 2);
        assertEq(t.usedMs, 54_000);
        assertEq(ledger.owed(runner), 54_000 * uint256(price) / 1000);
        vm.prank(runner);
        ledger.withdraw();
        vm.prank(manager);
        ledger.withdraw();
        assertEq(address(ledger).balance, 0);
    }

    function test_Fork_EIP712DomainUsesChain4663() public {
        if (!_onRobinhood()) return;
        NoctiqRetryBudget ledger = new NoctiqRetryBudget();
        bytes32 expected = keccak256(
            abi.encode(
                keccak256("EIP712Domain(string name,string version,uint256 chainId,address verifyingContract)"),
                keccak256("NoctiqRetryBudget"),
                keccak256("1"),
                uint256(4663),
                address(ledger)
            )
        );
        assertEq(ledger.domainSeparator(), expected);
    }
}
