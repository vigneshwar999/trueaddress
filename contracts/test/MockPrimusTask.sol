// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {IPrimusNetworkTask} from "../src/IPrimusNetworkTask.sol";

/// @dev Test double for the Primus Network task contract. One result per task, every field settable.
contract MockPrimusTask is IPrimusNetworkTask {
    struct Fake {
        uint8 status;
        address submitter;
        string url;
        string method;
        string body;
        string keyName;
        string parsePath;
        string data;
        uint64 timestamp;
        uint8 requestCount;
        uint8 resolveCount;
    }

    mapping(bytes32 => Fake) internal fakes;

    function set(bytes32 taskId, Fake calldata f) external {
        fakes[taskId] = f;
    }

    function queryTask(bytes32 taskId) external view returns (TaskInfo memory info) {
        Fake storage f = fakes[taskId];
        info.submitter = f.submitter;
        info.taskStatus = f.status;
        if (f.submitter == address(0)) return info;

        Attestation memory att;
        att.recipient = f.submitter;
        att.request = new AttNetworkRequest[](f.requestCount);
        for (uint256 i = 0; i < f.requestCount; i++) {
            att.request[i] = AttNetworkRequest(f.url, "", f.method, f.body);
        }
        att.responseResolve = new AttNetworkOneUrlResponseResolve[](1);
        att.responseResolve[0].oneUrlResponseResolve = new AttNetworkResponseResolve[](f.resolveCount);
        for (uint256 i = 0; i < f.resolveCount; i++) {
            att.responseResolve[0].oneUrlResponseResolve[i] = AttNetworkResponseResolve(f.keyName, "", f.parsePath);
        }
        att.data = f.data;
        att.timestamp = f.timestamp;

        info.taskResults = new TaskResult[](1);
        info.taskResults[0] = TaskResult({attestor: address(0xA77E), taskId: taskId, attestation: att});
    }
}
