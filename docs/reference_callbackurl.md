---
title: CallbackURL
description: Open x-callback-url requests.
---

Open x-callback-url requests.

Opens apps that support x-callback-url and waits for a response from the target application. You can find a list of apps that support x-callback-url at <a href="http://x-callback-url.com/apps/">x-callback-url.com/apps</a>.

## Methods

<span id="-new-callbackurl" class="api-anchor"></span>

### new CallbackURL(baseURL)

Construct CallbackURL.

```typescript
new CallbackURL(baseURL: string)
```

Constructs an object that opens x-callback-url requests and waits for a response from the target app.

#### Parameters

**`baseURL` `string`**

Base URL of the request. This is usally something like my-app://x-callback-url/action

<span id="-addparameter" class="api-anchor"></span>

### addParameter(name, value)

Construct CallbackURL.

```typescript
addParameter(name: string, value: string)
```

Appends a key/value pair to the base URL as a query parameter. The name and value are automatically encoded. Do not add the x-callback-url paramters, i.e. x-source, x-success, x-error and x-cancel as Scriptable will add those.

#### Parameters

**`name` `string`**

Name of the query parameter to add.

**`value` `string`**

Value of the query parameter to add.

<span id="-geturl" class="api-anchor"></span>

### getURL()

Creates the callback URL.

```typescript
getURL(): string
```

Creates a callback URL with the specified base URL and query parameters.

#### Return value

**`string`**

Configured callback URL.

<span id="-open" class="api-anchor"></span>

### open()

Opens the callback URL.

```typescript
open(): Promise<{string: string}>
```

Opens the target app and waits for the target app to perform the action. The returned promise contains the query parameters supplied by the target app when it invokes the callback. If the action failed in the target app or the action was cancelled, the promise will be rejected. The promise is also rejected if the action times out because the target app did not invoke the callback.

#### Return value

**`Promise<{string: string}>`**

Promise that provides the query parameters supplied by the target app when it invokes the callback.