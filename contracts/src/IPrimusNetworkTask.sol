// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

/// @notice Read-only slice of the Primus Network task contract.
/// @dev Struct layouts transcribed from the ABI shipped in the npm package
///      primuslabs/network-core-sdk 0.1.19 (dist/config/taskAbi.json), function `queryTask(bytes32)`.
///      Base Sepolia (84532) task contract: 0xC02234058caEaA9416506eABf6Ef3122fCA939E8.
///      Checked against a live task by test/ForkCircle.t.sol.
interface IPrimusNetworkTask {
    struct AttNetworkRequest {
        string url;
        string header;
        string method;
        string body;
    }

    struct AttNetworkResponseResolve {
        string keyName;
        string parseType;
        string parsePath;
    }

    struct AttNetworkOneUrlResponseResolve {
        AttNetworkResponseResolve[] oneUrlResponseResolve;
    }

    struct Attestation {
        address recipient;
        AttNetworkRequest[] request;
        AttNetworkOneUrlResponseResolve[] responseResolve;
        string data;
        string attConditions;
        uint64 timestamp;
        string additionParams;
    }

    struct TaskResult {
        address attestor;
        bytes32 taskId;
        Attestation attestation;
    }

    struct TaskInfo {
        string templateId;
        address submitter;
        address[] attestors;
        TaskResult[] taskResults;
        uint64 submittedAt;
        uint8 tokenSymbol;
        address callback;
        uint8 taskStatus; // 0 INIT, 1 SUCCESS, 2 PARTIAL_SUCCESS, 3 PARTIAL_SUCCESS_SETTLED, 4 FAILED
    }

    function queryTask(bytes32 taskId) external view returns (TaskInfo memory);
}
