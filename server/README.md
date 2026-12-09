# server

One Node.js backend for both `client` (chat widget) and `admin` (admin panel).

Not built yet (step 3). It will answer chat questions with the same shape the widget's mock uses:

```js
{ text: "markdown string", people: [{ name, rate, meta, tags, url, photo }], source: ["label", "url"] }
```

`people` and `source` are optional. Only `client/src/services/chatApi.js` will change to call it.
