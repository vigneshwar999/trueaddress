# Build log and Primus docs feedback

## 16 Dec 2026, 20:05–20:42 UTC (17 Dec local): first live attestations

1. **The native HTML parser accepts less XPath than the SDK's JS helper.**
   `getRawHtmlByXPath` in `network-core-sdk/dist/utils.js` uses jsdom, which accepted
   `(//table)[1]//tr[td[1][normalize-space()='Base']]`. The native attestation failed on it
   with `30005 ParseHtmlError [Find] can not find data by (`, after the task fee was paid.
   Only this one expression was tried, so which part the parser rejects is not isolated.
   `//*[@id='content']/div[2]/…/tr[6]` worked.
   Feedback: document which XPath subset the native parser supports, or check the path
   before `submitTask` so a bad path does not cost a fee.
2. **The SDK error that reaches the caller is generic.** The script saw
   `Undefined error. Please try again later.` (code 0). The useful 30005 text appeared only
   in the native log line.
3. The SDK adds `Accept-Encoding: identity` to every request (`assembly_params.js`). The
   Circle page came back uncompressed in our one run; other servers not checked.
4. **A network error during attestation still costs the fee, and the task stays INIT.**
   Run 4 hit `10003 PrimusServerNetworkError recv websocket header error`; the caller again
   got only `Undefined error. Please try again later.` (code 0). The task is left at status 0.
   Feedback: return the native error code to the caller, and say in the docs whether a task
   left INIT after such a failure can be retried or refunded.
5. **What the task contract stores differs from what was sent.** The SDK appends `?` to HTML
   parse paths, and `parseType` reads back empty (we sent `html`). Request headers read back
   empty too. A contract that pins these must pin the stored form; worth documenting.
