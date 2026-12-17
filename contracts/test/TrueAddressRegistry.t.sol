// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Test} from "forge-std/Test.sol";
import {TrueAddressRegistry} from "../src/TrueAddressRegistry.sol";
import {IPrimusNetworkTask} from "../src/IPrimusNetworkTask.sol";
import {MockPrimusTask} from "./MockPrimusTask.sol";

/// @dev Unit tests on a mock task contract. Source config and data bytes come from
///      packages/core/sources.json and the real task fixture, the same files the TS code tests.
contract TrueAddressRegistryTest is Test {
    MockPrimusTask internal primus;
    TrueAddressRegistry internal reg;
    address internal constant SUBMITTER = 0x45B8Ee5158294F9663ecD4716Bb06E05CE5271cd;
    string internal constant USDC = "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913";
    address internal constant USDC_ADDR = 0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913;
    string internal constant OTHER = "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA0DEAD";

    string internal url;
    string internal keyName;
    string internal parsePath;
    string internal realData;
    string[] internal template;

    function setUp() public {
        string memory src = vm.readFile("../packages/core/sources.json");
        url = vm.parseJsonString(src, ".sources[0].url");
        keyName = vm.parseJsonString(src, ".sources[0].keyName");
        parsePath = vm.parseJsonString(src, ".sources[0].parsePathOnchain");
        template = vm.parseJsonStringArray(src, ".sources[0].template");
        realData = vm.parseJsonString(vm.readFile("../packages/core/test/fixtures/circle-base-task.json"), ".data");

        primus = new MockPrimusTask();
        reg = new TrueAddressRegistry(IPrimusNetworkTask(address(primus)), SUBMITTER);
        reg.addSource("Circle", "USDC", "Base", 8453, url, keyName, parsePath, template);
    }

    function _good(string memory data, uint64 ts) internal view returns (MockPrimusTask.Fake memory) {
        return MockPrimusTask.Fake(1, SUBMITTER, url, "GET", "", keyName, parsePath, data, ts, 1, 1);
    }

    function test_templateRebuildsRealData() public view {
        assertEq(reg.expectedData(0, USDC), realData);
    }

    function test_recordAndCheck() public {
        primus.set("t1", _good(realData, 1000));
        assertEq(reg.record(0, "t1", USDC), USDC_ADDR);
        (bool found, uint256 id, TrueAddressRegistry.Entry memory e) = reg.check(8453, USDC_ADDR);
        assertTrue(found);
        assertEq(id, 0);
        assertEq(e.attestedAtMs, 1000);
        assertEq(e.taskId, bytes32("t1"));
        (found,,) = reg.check(1, USDC_ADDR); // other chain id
        assertFalse(found);
    }

    function test_lookAlikeIsNotFound() public {
        primus.set("t1", _good(realData, 1000));
        reg.record(0, "t1", USDC);
        (bool found,,) = reg.check(8453, 0x833589FcD6edb6e08F4C7c32D4f71b54BDa0DEad);
        assertFalse(found);
    }

    function test_rejectsAddressNotInData() public {
        primus.set("t1", _good(realData, 1000));
        vm.expectRevert(TrueAddressRegistry.DataNotInTask.selector);
        reg.record(0, "t1", OTHER);
    }

    function test_rejectsDifferentCaseOfSameAddress() public {
        primus.set("t1", _good(realData, 1000));
        vm.expectRevert(TrueAddressRegistry.DataNotInTask.selector);
        reg.record(0, "t1", "0x833589fcd6edb6e08f4c7c32d4f71b54bda02913");
    }

    function test_rejectsOtherLabel() public {
        // Same row shape but the page's first cell says "Base Sepolia".
        string memory sepoliaRow = vm.replace(realData, ">Base</td>", ">Base Sepolia</td>");
        primus.set("t1", _good(sepoliaRow, 1000));
        vm.expectRevert(TrueAddressRegistry.DataNotInTask.selector);
        reg.record(0, "t1", USDC);
    }

    function test_rejectsWrongUrl() public {
        MockPrimusTask.Fake memory f = _good(realData, 1000);
        f.url = string.concat(url, "?x=1");
        primus.set("t1", f);
        vm.expectRevert(TrueAddressRegistry.WrongRequest.selector);
        reg.record(0, "t1", USDC);
    }

    function test_rejectsPostOrBody() public {
        MockPrimusTask.Fake memory f = _good(realData, 1000);
        f.method = "POST";
        primus.set("t1", f);
        vm.expectRevert(TrueAddressRegistry.WrongRequest.selector);
        reg.record(0, "t1", USDC);
        f.method = "GET";
        f.body = "x";
        primus.set("t2", f);
        vm.expectRevert(TrueAddressRegistry.WrongRequest.selector);
        reg.record(0, "t2", USDC);
    }

    function test_rejectsTwoRequests() public {
        MockPrimusTask.Fake memory f = _good(realData, 1000);
        f.requestCount = 2;
        primus.set("t1", f);
        vm.expectRevert(TrueAddressRegistry.WrongRequest.selector);
        reg.record(0, "t1", USDC);
    }

    function test_rejectsWrongPath() public {
        MockPrimusTask.Fake memory f = _good(realData, 1000);
        f.parsePath = vm.replace(parsePath, "tr[6]", "tr[7]");
        primus.set("t1", f);
        vm.expectRevert(TrueAddressRegistry.WrongResolve.selector);
        reg.record(0, "t1", USDC);
    }

    function test_rejectsExtraRevealedField() public {
        MockPrimusTask.Fake memory f = _good(realData, 1000);
        f.resolveCount = 2;
        primus.set("t1", f);
        vm.expectRevert(TrueAddressRegistry.WrongResolve.selector);
        reg.record(0, "t1", USDC);
    }

    function test_rejectsUnfinishedOrFailedTask() public {
        // Unknown / INIT task, like run 4's task: status 0 and an empty result.
        vm.expectRevert(abi.encodeWithSelector(TrueAddressRegistry.TaskNotSuccessful.selector, uint8(0)));
        reg.record(0, "nope", USDC);
        MockPrimusTask.Fake memory f = _good(realData, 1000);
        f.status = 4;
        primus.set("t1", f);
        vm.expectRevert(abi.encodeWithSelector(TrueAddressRegistry.TaskNotSuccessful.selector, uint8(4)));
        reg.record(0, "t1", USDC);
    }

    function test_rejectsOtherSubmitter() public {
        MockPrimusTask.Fake memory f = _good(realData, 1000);
        f.submitter = address(0xBEEF);
        primus.set("t1", f);
        vm.expectRevert(abi.encodeWithSelector(TrueAddressRegistry.WrongSubmitter.selector, address(0xBEEF)));
        reg.record(0, "t1", USDC);
    }

    function test_rejectsReuseAndOlderProof() public {
        primus.set("t1", _good(realData, 1000));
        reg.record(0, "t1", USDC);
        vm.expectRevert(abi.encodeWithSelector(TrueAddressRegistry.TaskAlreadyUsed.selector, bytes32("t1")));
        reg.record(0, "t1", USDC);
        primus.set("t0", _good(realData, 999));
        vm.expectRevert(abi.encodeWithSelector(TrueAddressRegistry.StaleAttestation.selector, uint64(999), uint64(1000)));
        reg.record(0, "t0", USDC);
    }

    function test_newerProofWithNewAddressReplacesOld() public {
        primus.set("t1", _good(realData, 1000));
        reg.record(0, "t1", USDC);
        primus.set("t2", _good(reg.expectedData(0, OTHER), 2000));
        reg.record(0, "t2", OTHER);
        (bool oldFound,,) = reg.check(8453, USDC_ADDR);
        (bool newFound,,) = reg.check(8453, reg.parseAddress(OTHER));
        assertFalse(oldFound);
        assertTrue(newFound);
    }

    function test_inactiveSource() public {
        primus.set("t1", _good(realData, 1000));
        reg.record(0, "t1", USDC);
        reg.setSourceActive(0, false);
        (bool found,,) = reg.check(8453, USDC_ADDR);
        assertFalse(found);
        primus.set("t2", _good(realData, 2000));
        vm.expectRevert(abi.encodeWithSelector(TrueAddressRegistry.SourceInactive.selector, uint256(0)));
        reg.record(0, "t2", USDC);
    }

    function test_onlyOwnerAdmin() public {
        vm.startPrank(address(0xBAD));
        vm.expectRevert(TrueAddressRegistry.NotOwner.selector);
        reg.setSourceActive(0, false);
        vm.expectRevert(TrueAddressRegistry.NotOwner.selector);
        reg.setPrimusSubmitter(address(1));
        vm.expectRevert(TrueAddressRegistry.NotOwner.selector);
        reg.addSource("x", "x", "x", 1, "u", "k", "p", template);
        vm.stopPrank();
    }

    function test_parseAddress() public {
        assertEq(reg.parseAddress(USDC), USDC_ADDR);
        assertEq(reg.parseAddress("0x833589fcd6edb6e08f4c7c32d4f71b54bda02913"), USDC_ADDR);
        vm.expectRevert(TrueAddressRegistry.BadAddressString.selector);
        reg.parseAddress("0x833589fCD6eDb6E08f4c7C32D4f71b54bdA0291");
        vm.expectRevert(TrueAddressRegistry.BadAddressString.selector);
        reg.parseAddress("0x833589fCD6eDb6E08f4c7C32D4f71b54bdA0291g");
        vm.expectRevert(TrueAddressRegistry.BadAddressString.selector);
        reg.parseAddress("0x0000000000000000000000000000000000000000");
    }

    function test_mixedCaseRowEthereum() public {
        // Ethereum's row has the address lowercase in the link and checksummed in <code>.
        string memory src = vm.readFile("../packages/core/sources.json");
        string memory pred = vm.readFile("../packages/core/test/fixtures/predicted-data.json");
        string memory ethData = vm.parseJsonString(pred, "$['circle-usdc-ethereum'].data");
        string memory ethAddr = vm.parseJsonString(pred, "$['circle-usdc-ethereum'].address");
        uint256 id = reg.addSource(
            "Circle", "USDC", "Ethereum", 1, url,
            vm.parseJsonString(src, ".sources[1].keyName"),
            vm.parseJsonString(src, ".sources[1].parsePathOnchain"),
            vm.parseJsonStringArray(src, ".sources[1].template")
        );
        MockPrimusTask.Fake memory f = _good(ethData, 1000);
        f.keyName = vm.parseJsonString(src, ".sources[1].keyName");
        f.parsePath = vm.parseJsonString(src, ".sources[1].parsePathOnchain");
        primus.set("e1", f);
        assertEq(reg.expectedData(id, ethAddr), ethData);
        reg.record(id, "e1", ethAddr);
        (bool found, uint256 sid,) = reg.check(1, 0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48);
        assertTrue(found);
        assertEq(sid, id);
        // Same address is not proven for Base.
        (found,,) = reg.check(8453, 0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48);
        assertFalse(found);
    }

    function testFuzz_onlyExactAddressMatches(address a) public {
        vm.assume(a != USDC_ADDR && a != address(0));
        primus.set("t1", _good(realData, 1000));
        string memory s = vm.toString(a); // checksummed
        vm.expectRevert(TrueAddressRegistry.DataNotInTask.selector);
        reg.record(0, "t1", s);
    }
}
