# Browser security design

## Status and decision
This is a design decision, not an implemented or verified control. Remote browser execution must remain disabled until all release tests below pass in the actual runner environment.

Choose a controlled, explicit HTTP CONNECT egress proxy in a separate least-privilege process or isolated service. Chromium receives only the proxy endpoint. The browser runner has no direct network route; host/container firewall rules permit its outbound traffic only to the proxy. The proxy is the sole component allowed outbound connections and rejects destinations outside policy. If the operating environment cannot enforce this separation, do not enable remote runs.

For HTTPS, the proxy does not terminate TLS. It validates the requested host and port, resolves and classifies the destination, pins the outbound socket to one approved resolved address, then tunnels bytes. TLS hostname verification remains in Chromium. HTTP requests are also routed through the proxy. Proxy policy applies separately to every connection, so redirects and subresources cannot inherit a prior approval.

## Address and destination policy
- Accept only `http` and `https`, ports 80 and 443 by default, no URL credentials, no malformed/ambiguous numeric host forms, and no zone-scoped IPv6 literals.
- Normalize IDNA hostnames before policy checks. Resolve A and AAAA records through a controlled resolver with a 2 second deadline and bounded answer count.
- For IPv4, deny unspecified, current-network, loopback (127/8), private (10/8, 172.16/12, 192.168/16), shared address (100.64/10), link-local (169.254/16), protocol-assignment, documentation, benchmarking, multicast, reserved/broadcast, and metadata destinations. Maintain a deny table based on IANA special-purpose registries and explicitly test metadata service addresses.
- For IPv6, deny unspecified, loopback, IPv4-mapped (classify the embedded IPv4 too), link-local (fe80::/10), unique-local (fc00::/7), multicast (ff00::/8), documentation, discard-only, translation/special-purpose ranges, and any additional non-global ranges in the maintained IANA policy table. Deny zone IDs.
- Public global unicast is not automatically trusted: only HTTP/HTTPS and configured ports are permitted. The user remains responsible for authorization to test the public target.
- Literal IP URLs are classified directly; DNS is not used to bypass classification.
- If a hostname answer contains any denied address, deny the entire hostname rather than selecting a public answer. This avoids mixed-answer ambiguity.

## Rebinding and connection pinning
The proxy resolves immediately before each outbound connection, rejects the hostname if any answer is disallowed, selects one approved address, and connects directly to that numeric address without a second hostname lookup. It retains the original hostname for HTTP Host and TLS SNI semantics. A retry must repeat resolution and classification. Thus an answer change after validation cannot redirect that already-pinned socket; the next connection is checked again. DNS cache is disabled for authorization decisions; OS/resolver caching must not control the pinned socket destination. Log a bounded decision code, hostname, and selected IP only in protected operational logs; redact query strings and credentials.

## Redirects, subresources, iframes, and WebSockets
Chromium request routing blocks non-HTTP(S) schemes, downloads, and direct connections. The proxy validates every new CONNECT/request. Chromium is configured to use the proxy with bypass lists disabled; the runner does not install a catch-all exception. Redirects are limited to five per navigation chain and each new host/connection is re-authorized by the proxy. Subresources and iframe requests use the same proxy path and policy; requests to private destinations are denied even when embedded by a public page.

WebSocket upgrades are unsupported in the challenge release and denied. If later supported, the proxy must validate the destination using the same rules and enforce connection lifetime, message/byte limits, and close behavior before the feature is enabled.

## Limits
The following are proposed future remote-run defaults from `product-requirements.md`: 90 seconds per run; 20 document navigations; 5 redirects per chain; 1 active run; 100 total requests; 10 MiB per inspected response; one 5 MiB full-page screenshot; 30-day evidence retention with a 500 MiB total budget; one Chromium process, target 1 GiB memory and 1 CPU core per run. These are not the implemented Stage 2 local evidence limits. Enforce CPU/memory using an OS or container mechanism, not application estimates. Bound proxy connection count, DNS duration, connect/TLS duration (5 seconds each), and idle tunnel duration (10 seconds). Remote-run limits remain proposals until tested.

## Milestone 3 Stage 2 local evidence storage

The isolated `EvidenceStorage` service accepts only the `screenshot` type with `image/png`, checks the PNG signature, and applies the Stage 1 local limits: 2 MiB per file, 100 MiB total, and a 30-day expiry value. The evidence directory must be explicitly configured by its internal constructor; the service is not yet wired into API startup and has no upload/download endpoint. It generates `evi_<32 lowercase hex>.png` identifiers and never uses a caller-provided filename as a path.

Writes use exclusive generated temporary files, flush/close before publication, and a same-directory hard link to avoid exposing partial content or replacing an existing identifier. Reads validate the identifier, reject symlink/non-file paths, resolve the target within the configured directory, and enforce the size limit. Cleanup only considers generated names, preserves identifiers supplied as valid database records, removes temporary files after a one-hour grace period, and removes unreferenced final files after a 24-hour grace period. Cleanup is available as an internal operation; no scheduled retention cleanup is implemented.

The service rejects a symlinked evidence directory and checks file symlinks before reads. The Windows test environment denied file-symlink creation, so the file-symlink test is skipped; the directory-junction rejection test passed. Directory ACLs, same-user race resistance, and host-level isolation are not established by this service. Storage budget serialization is per Node process, not cross-process. SQLite relations also cannot express that an `Evidence.runId` must match its `TestResult.runId`; `PrismaRunRepository` checks that association before metadata insertion. Direct SQL can bypass application status/type validation. These are implementation limits, not claims of full host or database security.

## Failure behavior
- Proxy unavailable, DNS timeout, ambiguous answers, blocked IP, disallowed port, redirect-policy violation, or proxy failure: deny the request and classify as `network` or `infrastructure` with a specific bounded reason; never label it an application bug.
- Direct egress attempt: firewall denies it; the run fails closed as infrastructure/security-policy failure.
- Limit exceeded: stop the relevant request or run and record an explicit policy/limit result. Never silently omit a failed required check.
- Runner cannot establish isolation, proxy configuration, or resource limits: fail startup and keep remote execution disabled.
- Evidence storage failure does not erase findings or mark the run successful; record the storage failure and terminal state per run orchestration rules.

## Security tests required before remote runs
1. Unit tests classify representative IPv4/IPv6 special, private, mapped, multicast, documentation, and metadata addresses; include boundary and malformed encodings.
2. Resolver tests deny mixed public/private answers, all-private answers, excessive answers, and DNS timeout.
3. Pinning test changes DNS after resolution and proves the socket remains on the approved IP; a retry must re-resolve.
4. Integration tests attempt loopback, private, link-local, metadata, reserved, alternate numeric host forms, and disallowed ports through the actual runner and verify proxy denial.
5. Redirect tests cover public-to-private, hostname changes, redirect loops, and more than five hops.
6. Browser tests cover private subresources, iframes, service-worker initiated requests, and direct-egress attempts; all must be blocked by proxy/firewall.
7. Verify WebSocket upgrades are denied.
8. Verify proxy bypass cannot be configured through browser launch flags, environment variables, or URL syntax.
9. Verify timeout, request count, response size, screenshot size, CPU/memory, concurrency, and evidence quota limits produce bounded terminal outcomes.
10. Run these tests in the exact OS/container/network environment intended for remote execution and retain logs/results as evidence. Mock-only tests are insufficient for the release gate.

## Guarantees and limitations
If implemented as designed and backed by effective network isolation, the proxy can ensure that outbound TCP connections from the runner go through policy checks and that each connection uses a classified, pinned destination. It cannot prove that a target is authorized, that public content is safe, or that the target response is truthful. It does not prevent application-level vulnerabilities in Chromium, proxy compromise, host compromise, or all covert channels. Without enforceable firewall/container isolation, proxy configuration alone can be bypassed and provides no acceptable remote-target guarantee. In that case remote execution stays disabled.
