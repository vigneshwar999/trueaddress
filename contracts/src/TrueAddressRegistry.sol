// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {IPrimusNetworkTask} from "./IPrimusNetworkTask.sol";

/// @title TrueAddressRegistry
/// @notice Addresses that an official web page was proven (by a Primus zkTLS attestation) to show.
///         Example: Circle's USDC address page shows "Base" next to 0x8335…2913.
///
/// What a record proves, checked here against the Primus Network task contract:
///   - the Primus task status is SUCCESS and the task was submitted by `primusSubmitter`
///   - the attestation made exactly one GET request, with no body, to the source's exact URL
///   - it revealed exactly one field, with the source's pinned key name and parse path
///   - its data equals the source's pinned template with the given address string filled in.
///     The template holds the page's own label (for example the cell text "Base"), so the label
///     is part of what Primus proved, not something we add.
///   - attestations only move forward in time per source
///
/// What is NOT proven, and is set by the owner when adding a source:
///   - that the label "Base" means chain id 8453 (`chainId` is our mapping)
///   - the issuer / asset names ("Circle", "USDC") shown to users
///   - which pages count as official
/// Request headers read back empty from the Primus task contract on every task we checked, so the contract cannot see
/// what headers were sent. That is why only tasks from `primusSubmitter` are accepted.
contract TrueAddressRegistry {
    uint8 internal constant TASK_SUCCESS = 1;

    struct Source {
        string issuer; // display name, e.g. "Circle" (owner-set)
        string asset; // display name, e.g. "USDC" (owner-set)
        string chainLabel; // the label as the page shows it, e.g. "Base" (also inside template)
        uint256 chainId; // owner's mapping of chainLabel to a chain id, e.g. 8453
        string url; // exact attested URL
        string keyName; // exact revealed key name
        string parsePath; // exact parse path as the task contract stores it
        string[] template; // data == template[0] + addr + template[1] + addr + ... + template[n]
        bool active;
    }

    struct Entry {
        address addr;
        uint64 attestedAtMs; // Primus attestation timestamp (ms)
        uint64 recordedAt; // block timestamp (s)
        bytes32 taskId;
    }

    IPrimusNetworkTask public immutable primusTask;
    address public owner;
    address public primusSubmitter;

    Source[] internal _sources;
    mapping(uint256 => Entry) internal _current; // sourceId => latest entry
    /// chainId => address => sourceId + 1 (0 = not found)
    mapping(uint256 => mapping(address => uint256)) internal _lookup;
    mapping(bytes32 => bool) public usedTask;

    event SourceAdded(uint256 indexed sourceId, string issuer, string asset, string chainLabel, uint256 chainId, string url);
    event SourceActive(uint256 indexed sourceId, bool active);
    event AddressRecorded(
        uint256 indexed sourceId, address indexed addr, uint256 indexed chainId, bytes32 taskId, uint64 attestedAtMs, address previous
    );
    event PrimusSubmitterSet(address submitter);
    event OwnershipTransferred(address indexed previousOwner, address indexed newOwner);

    error NotOwner();
    error ZeroAddress();
    error BadTemplate();
    error UnknownSource(uint256 sourceId);
    error SourceInactive(uint256 sourceId);
    error TaskAlreadyUsed(bytes32 taskId);
    error TaskNotSuccessful(uint8 status);
    error WrongSubmitter(address submitter);
    error DataNotInTask();
    error WrongRequest();
    error WrongResolve();
    error BadAddressString();
    error StaleAttestation(uint64 attestedAtMs, uint64 currentAttestedAtMs);

    modifier onlyOwner() {
        if (msg.sender != owner) revert NotOwner();
        _;
    }

    constructor(IPrimusNetworkTask primusTask_, address primusSubmitter_) {
        if (address(primusTask_) == address(0) || primusSubmitter_ == address(0)) revert ZeroAddress();
        primusTask = primusTask_;
        owner = msg.sender;
        primusSubmitter = primusSubmitter_;
        emit OwnershipTransferred(address(0), msg.sender);
        emit PrimusSubmitterSet(primusSubmitter_);
    }

    // ── writes ──────────────────────────────────────────────────────────────

    /// @notice Record the address a Primus task proved for a source. Anyone may call;
    ///         every check is against the Primus task contract.
    /// @param addrString the address exactly as the page shows it (case matters for the match).
    function record(uint256 sourceId, bytes32 taskId, string calldata addrString) external returns (address addr) {
        if (sourceId >= _sources.length) revert UnknownSource(sourceId);
        Source storage s = _sources[sourceId];
        if (!s.active) revert SourceInactive(sourceId);
        if (usedTask[taskId]) revert TaskAlreadyUsed(taskId);

        addr = parseAddress(addrString);
        bytes32 dataHash = keccak256(bytes(expectedData(sourceId, addrString)));
        uint64 attestedAtMs = _verifyTask(s, taskId, dataHash);

        Entry storage cur = _current[sourceId];
        if (attestedAtMs <= cur.attestedAtMs) revert StaleAttestation(attestedAtMs, cur.attestedAtMs);

        address previous = cur.addr;
        if (previous != address(0) && previous != addr && _lookup[s.chainId][previous] == sourceId + 1) {
            delete _lookup[s.chainId][previous];
        }
        usedTask[taskId] = true;
        _lookup[s.chainId][addr] = sourceId + 1;
        // forge-lint: disable-next-line(unsafe-typecast)
        _current[sourceId] = Entry(addr, attestedAtMs, uint64(block.timestamp), taskId);
        emit AddressRecorded(sourceId, addr, s.chainId, taskId, attestedAtMs, previous);
    }

    function _verifyTask(Source storage s, bytes32 taskId, bytes32 dataHash) internal view returns (uint64) {
        IPrimusNetworkTask.TaskInfo memory info = primusTask.queryTask(taskId);
        if (info.taskStatus != TASK_SUCCESS) revert TaskNotSuccessful(info.taskStatus);
        if (info.submitter != primusSubmitter) revert WrongSubmitter(info.submitter);

        for (uint256 i = 0; i < info.taskResults.length; i++) {
            IPrimusNetworkTask.Attestation memory att = info.taskResults[i].attestation;
            if (keccak256(bytes(att.data)) != dataHash) continue;
            // The matching result must come from exactly the pinned request and field.
            // forge-lint: disable-next-line(require-revert-in-loop)
            if (
                att.request.length != 1 || !_eq(att.request[0].url, s.url) || !_eq(att.request[0].method, "GET")
                    || bytes(att.request[0].body).length != 0
            ) revert WrongRequest();
            // forge-lint: disable-next-line(require-revert-in-loop)
            if (
                att.responseResolve.length != 1 || att.responseResolve[0].oneUrlResponseResolve.length != 1
                    || !_eq(att.responseResolve[0].oneUrlResponseResolve[0].keyName, s.keyName)
                    || !_eq(att.responseResolve[0].oneUrlResponseResolve[0].parsePath, s.parsePath)
            ) revert WrongResolve();
            return att.timestamp;
        }
        revert DataNotInTask();
    }

    // ── admin ───────────────────────────────────────────────────────────────

    function addSource(
        string calldata issuer,
        string calldata asset,
        string calldata chainLabel,
        uint256 chainId,
        string calldata url,
        string calldata keyName,
        string calldata parsePath,
        string[] calldata template
    ) external onlyOwner returns (uint256 sourceId) {
        if (template.length < 2 || bytes(url).length == 0 || bytes(keyName).length == 0) revert BadTemplate();
        sourceId = _sources.length;
        Source storage s = _sources.push();
        s.issuer = issuer;
        s.asset = asset;
        s.chainLabel = chainLabel;
        s.chainId = chainId;
        s.url = url;
        s.keyName = keyName;
        s.parsePath = parsePath;
        for (uint256 i = 0; i < template.length; i++) {
            s.template.push(template[i]);
        }
        s.active = true;
        emit SourceAdded(sourceId, issuer, asset, chainLabel, chainId, url);
    }

    /// @notice Deactivating stops new records and makes `check` report not found for this source.
    function setSourceActive(uint256 sourceId, bool active) external onlyOwner {
        if (sourceId >= _sources.length) revert UnknownSource(sourceId);
        _sources[sourceId].active = active;
        emit SourceActive(sourceId, active);
    }

    function setPrimusSubmitter(address submitter_) external onlyOwner {
        if (submitter_ == address(0)) revert ZeroAddress();
        primusSubmitter = submitter_;
        emit PrimusSubmitterSet(submitter_);
    }

    function transferOwnership(address newOwner) external onlyOwner {
        if (newOwner == address(0)) revert ZeroAddress();
        emit OwnershipTransferred(owner, newOwner);
        owner = newOwner;
    }

    // ── views ───────────────────────────────────────────────────────────────

    /// @notice Is `addr` the address an active source's page was last proven to show for `chainId`?
    function check(uint256 chainId, address addr) external view returns (bool found, uint256 sourceId, Entry memory entry) {
        uint256 v = _lookup[chainId][addr];
        if (v == 0) return (false, 0, entry);
        sourceId = v - 1;
        if (!_sources[sourceId].active) return (false, sourceId, entry);
        return (true, sourceId, _current[sourceId]);
    }

    function sourceCount() external view returns (uint256) {
        return _sources.length;
    }

    function getSource(uint256 sourceId) external view returns (Source memory) {
        return _sources[sourceId];
    }

    function currentEntry(uint256 sourceId) external view returns (Entry memory) {
        return _current[sourceId];
    }

    /// @notice The exact attestation.data a task must hold for `addrString` on this source.
    function expectedData(uint256 sourceId, string memory addrString) public view returns (string memory out) {
        string[] storage t = _sources[sourceId].template;
        out = t[0];
        for (uint256 i = 1; i < t.length; i++) {
            out = string.concat(out, addrString, t[i]);
        }
    }

    /// @notice "0x" + 40 hex digits (any case) to address; rejects anything else and the zero address.
    function parseAddress(string memory s) public pure returns (address) {
        bytes memory b = bytes(s);
        if (b.length != 42 || b[0] != "0" || b[1] != "x") revert BadAddressString();
        uint160 v;
        for (uint256 i = 2; i < 42; i++) {
            uint8 c = uint8(b[i]);
            uint8 d;
            if (c >= 48 && c <= 57) d = c - 48;
            else if (c >= 97 && c <= 102) d = c - 87;
            else if (c >= 65 && c <= 70) d = c - 55;
            else revert BadAddressString();
            v = v * 16 + d;
        }
        if (v == 0) revert BadAddressString();
        return address(v);
    }

    function _eq(string memory a, string memory b) internal pure returns (bool) {
        return keccak256(bytes(a)) == keccak256(bytes(b));
    }
}
