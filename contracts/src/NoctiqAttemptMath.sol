// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

/// @title NoctiqAttemptMath
/// @notice Pure helpers for one task budget shared by every attempt: how much an attempt may use, what it costs and how
///         much ETH has to be held up front. All durations are milliseconds; prices are wei per second.
library NoctiqAttemptMath {
    /// @dev Cost of `durationMs` at `priceWeiPerSecond`, rounded down (the runner is never paid for a part of a wei).
    function costOf(uint64 durationMs, uint128 priceWeiPerSecond) internal pure returns (uint256) {
        return (uint256(durationMs) * uint256(priceWeiPerSecond)) / 1000;
    }

    /// @dev ETH to hold for `budgetMs` at `priceWeiPerSecond`, rounded up, so the sum of every rounded-down attempt cost
    ///      always fits inside what was held.
    function holdFor(uint64 budgetMs, uint128 priceWeiPerSecond) internal pure returns (uint256) {
        uint256 p = uint256(budgetMs) * uint256(priceWeiPerSecond);
        return p == 0 ? 0 : (p - 1) / 1000 + 1;
    }

    /// @dev What gets recorded for a reported duration: never more than the allowance the attempt started with.
    /// @return recorded the milliseconds that count against the budget
    /// @return capped   true when the report was above the allowance (the attempt ran into the hard stop)
    function capDuration(uint64 reportedMs, uint64 allowanceMs) internal pure returns (uint64 recorded, bool capped) {
        if (reportedMs > allowanceMs) return (allowanceMs, true);
        return (reportedMs, false);
    }
}
