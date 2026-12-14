---
title: Message
description: Sends a message.
---

Sends a message.

Presents UI for sending a message.

## Properties

### body

Body of the message.

```typescript
body: string
```

Body of the message to send. You will have a chance to modify this before the message is sent.

### recipients

Recipients of the message.

```typescript
recipients: [string]
```

Array of recipients to send the message to. Elements in the array should be phone numbers. You will have a chance to modify this before the message is sent.

## Methods

<span id="-new-message" class="api-anchor"></span>

### new Message()

Constructs a message.

```typescript
new Message()
```

Constructs a message to be sent either as a text message or an iMessage.

<span id="-adddataattachment" class="api-anchor"></span>

### addDataAttachment(data, uti, filename)

Adds a data attachment to the message.

```typescript
addDataAttachment(data: Data, uti: string, filename: string)
```

When adding a data attachment to the message, you are responsible for providing a valid Uniform Type Identifier and filename. It is advised to use `addImageAttachment` and `addFileAttachment` whenever possible.

#### Parameters

**`data` `Data`**

Data representation of file to add to the message.

**`uti` `string`**

UTI of file represented by the data.

**`filename` `string`**

Name of the file represented by the data.

<span id="-addfileattachment" class="api-anchor"></span>

### addFileAttachment(filePath)

Adds a file attachment to the message.

```typescript
addFileAttachment(filePath: string)
```

#### Parameters

**`filePath` `string`**

Path of file to add to the message.

<span id="-addimageattachment" class="api-anchor"></span>

### addImageAttachment(image)

Adds an image attachment to the message.

```typescript
addImageAttachment(image: Image)
```

#### Parameters

**`image` `Image`**

Image to add to the message.

<span id="-send" class="api-anchor"></span>

### send()

Send the message.

```typescript
send(): Promise
```

Presents a screen from which the message can be sent. The message will not be sent until you have confirmed it from the presented screen.

#### Return value

**`Promise`**

Promise that is fulfilled when the message have been sent.