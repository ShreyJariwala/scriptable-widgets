---
title: config
description: Configuration the script runs with.
---

Configuration the script runs with.

Contains information about the configuration the script is currently being run under.

## Properties

### runsFromHomeScreen

```typescript
runsFromHomeScreen: bool
```

Whether the script was run from a legacy Home Screen icon.

Existing Home Screen icons continue to set this property. Running a script through Shortcuts does not set it, even when the shortcut is launched from the Home Screen.

Read-only.

### runsInAccessoryWidget

```typescript
runsInAccessoryWidget: bool
```

Whether the script is running in a widget.

This is true when running in an accessory widget. These widgets can appear on the Lock Screen. Accessory widgets are only available starting from iOS 16.

Read-only.

### runsInActionExtension

```typescript
runsInActionExtension: bool
```

Whether the script is running in the action extension.

Read-only.

### runsInApp

```typescript
runsInApp: bool
```

Whether the script is running in the app.

Read-only.

### runsInNotification

```typescript
runsInNotification: bool
```

Whether the script is running in a notification.

Read-only.

### runsInWidget

```typescript
runsInWidget: bool
```

Whether the script is running in a widget.

This is true both when running in a widget on the Home Screen and when running in a widget on the Lock Screen.

Read-only.

### runsWithSiri

```typescript
runsWithSiri: bool
```

Whether the script is running with Siri.

Read-only.

### widgetFamily

```typescript
widgetFamily: string
```

The size of the widget the script is running in.

Possible values are: `small`, `medium`, `large`, `extraLarge`, `extraLargePortrait`, `accessoryRectangular`, `accessoryInline`, `accessoryCircular`, and `null`. The value is `null` when the script is not running in a widget.

`extraLarge` is only available on iPads running iPadOS 15. `accessoryRectangular`, `accessoryInline`, and `accessoryCircular` are only available starting from iOS 16.
`extraLargePortrait` is only available starting from iOS and iPadOS 27.

Read-only.