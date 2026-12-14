---
title: Reminder
description: Manages reminders in calendars.
---

Manages reminders in calendars.

Used for creating, fetching and removing reminders from your calendars.

## Properties

### calendar

Calendar the reminder is stored in.

```typescript
calendar: Calendar
```

### completionDate

Completion date of reminder.

```typescript
completionDate: Date
```

Read-only.

### creationDate

Creation date of reminder.

```typescript
creationDate: Date
```

Read-only.

### dueDate

Due date of reminder.

```typescript
dueDate: Date
```

### dueDateIncludesTime

Whether the due date includes a time.

```typescript
dueDateIncludesTime: bool
```

When this is true, assignments to the `dueDate` property will include a time, when this is false, the time component of the date will be ignored. Defaults to true.

### identifier

Identifier of reminder.

```typescript
identifier: string
```

Read-only.

### isCompleted

Whether the reminder is completed.

```typescript
isCompleted: bool
```

### isOverdue

Whether the reminder is overdue.

```typescript
isOverdue: bool
```

Read-only.

### notes

Notes associated with reminder.

```typescript
notes: string
```

### priority

Priority of reminder.

```typescript
priority: number
```

Specifies the prirority of the reminder with 0 representing an undefined priority, 1 the highest priority, and 9 the lowest priority.

### title

Title of reminder.

```typescript
title: string
```

## Methods

<span id="-new-reminder" class="api-anchor"></span>

### new Reminder()

Constructs a reminder.

```typescript
new Reminder()
```

In order to add the reminder to your calendar, you must call the save() function.

<span id="-addrecurrencerule" class="api-anchor"></span>

### addRecurrenceRule(recurrenceRule)

Adds a recurrence rule.

```typescript
addRecurrenceRule(recurrenceRule: RecurrenceRule)
```

Recurrence rules specify when the reminder should be repeated. See the documentation of RecurrenceRule for more information on creating rules.

#### Parameters

**`recurrenceRule` `RecurrenceRule`**

Recurrence rule to add to the reminder.

<span id="all" class="api-anchor"></span>

### all(calendars)

Fetches all reminders.

```typescript
static all(calendars: [Calendar]): Promise<[Reminder]>
```

For performance reasons iOS limits fetched results to events within a four year timespan.

#### Parameters

**`calendars` `[Calendar]`**

Calendars to fetch reminders for. Defaults to all calendars.

#### Return value

**`Promise<[Reminder]>`**

Promise that provides the reminders when fulfilled.

<span id="allcompleted" class="api-anchor"></span>

### allCompleted(calendars)

Fetches all completed reminders.

```typescript
static allCompleted(calendars: [Calendar]): Promise<[Reminder]>
```

For performance reasons iOS limits fetched results to events within a four year timespan.

#### Parameters

**`calendars` `[Calendar]`**

Calendars to fetch reminders for. Defaults to all calendars.

#### Return value

**`Promise<[Reminder]>`**

Promise that provides the reminders when fulfilled.

<span id="allduebetween" class="api-anchor"></span>

### allDueBetween(startDate, endDate, calendars)

Fetches due reminders.

```typescript
static allDueBetween(startDate: Date, endDate: Date, calendars: [Calendar]): Promise<[Reminder]>
```

Fetches reminders that are due within the time interval constituted by
the start and end dates.

#### Parameters

**`startDate` `Date`**



**`endDate` `Date`**



**`calendars` `[Calendar]`**

Calendars to fetch reminders for. Defaults to all calendars.

#### Return value

**`Promise<[Reminder]>`**

Promise that provides the reminders when fulfilled.

<span id="allduelastweek" class="api-anchor"></span>

### allDueLastWeek(calendars)

Fetches all reminders due last week.

```typescript
static allDueLastWeek(calendars: [Calendar]): Promise<[Reminder]>
```

#### Parameters

**`calendars` `[Calendar]`**

Calendars to fetch reminders for. Defaults to all calendars.

#### Return value

**`Promise<[Reminder]>`**

Promise that provides the reminders when fulfilled.

<span id="allduenextweek" class="api-anchor"></span>

### allDueNextWeek(calendars)

Fetches all reminders due next week.

```typescript
static allDueNextWeek(calendars: [Calendar]): Promise<[Reminder]>
```

#### Parameters

**`calendars` `[Calendar]`**

Calendars to fetch reminders for. Defaults to all calendars.

#### Return value

**`Promise<[Reminder]>`**

Promise that provides the reminders when fulfilled.

<span id="allduethisweek" class="api-anchor"></span>

### allDueThisWeek(calendars)

Fetches all reminders due this week.

```typescript
static allDueThisWeek(calendars: [Calendar]): Promise<[Reminder]>
```

#### Parameters

**`calendars` `[Calendar]`**

Calendars to fetch reminders for. Defaults to all calendars.

#### Return value

**`Promise<[Reminder]>`**

Promise that provides the reminders when fulfilled.

<span id="allduetoday" class="api-anchor"></span>

### allDueToday(calendars)

Fetches all reminders due today.

```typescript
static allDueToday(calendars: [Calendar]): Promise<[Reminder]>
```

#### Parameters

**`calendars` `[Calendar]`**

Calendars to fetch reminders for. Defaults to all calendars.

#### Return value

**`Promise<[Reminder]>`**

Promise that provides the reminders when fulfilled.

<span id="allduetomorrow" class="api-anchor"></span>

### allDueTomorrow(calendars)

Fetches all reminders due tomorrow.

```typescript
static allDueTomorrow(calendars: [Calendar]): Promise<[Reminder]>
```

#### Parameters

**`calendars` `[Calendar]`**

Calendars to fetch reminders for. Defaults to all calendars.

#### Return value

**`Promise<[Reminder]>`**

Promise that provides the reminders when fulfilled.

<span id="alldueyesterday" class="api-anchor"></span>

### allDueYesterday(calendars)

Fetches all reminders due yesterday.

```typescript
static allDueYesterday(calendars: [Calendar]): Promise<[Reminder]>
```

#### Parameters

**`calendars` `[Calendar]`**

Calendars to fetch reminders for. Defaults to all calendars.

#### Return value

**`Promise<[Reminder]>`**

Promise that provides the reminders when fulfilled.

<span id="allincomplete" class="api-anchor"></span>

### allIncomplete(calendars)

Fetches all incomplete reminders.

```typescript
static allIncomplete(calendars: [Calendar]): Promise<[Reminder]>
```

For performance reasons iOS limits fetched results to events within a four year timespan.

#### Parameters

**`calendars` `[Calendar]`**

Calendars to fetch reminders for. Defaults to all calendars.

#### Return value

**`Promise<[Reminder]>`**

Promise that provides the reminders when fulfilled.

<span id="completedbetween" class="api-anchor"></span>

### completedBetween(startDate, endDate, calendars)

Fetches completed reminders.

```typescript
static completedBetween(startDate: Date, endDate: Date, calendars: [Calendar]): Promise<[Reminder]>
```

Fetches reminders that were completed within the time interval constituted by the start and end dates.

#### Parameters

**`startDate` `Date`**



**`endDate` `Date`**



**`calendars` `[Calendar]`**

Calendars to fetch reminders for. Defaults to all calendars.

#### Return value

**`Promise<[Reminder]>`**

Promise that provides the reminders when fulfilled.

<span id="completedduebetween" class="api-anchor"></span>

### completedDueBetween(startDate, endDate, calendars)

Fetches completed reminders.

```typescript
static completedDueBetween(startDate: Date, endDate: Date, calendars: [Calendar]): Promise<[Reminder]>
```

Fetches reminders that are completed and that were due within the time interval constituted by the start and end dates.

#### Parameters

**`startDate` `Date`**



**`endDate` `Date`**



**`calendars` `[Calendar]`**

Calendars to fetch reminders for. Defaults to all calendars.

#### Return value

**`Promise<[Reminder]>`**

Promise that provides the reminders when fulfilled.

<span id="completedduelastweek" class="api-anchor"></span>

### completedDueLastWeek(calendars)

Fetches completed reminders due last week.

```typescript
static completedDueLastWeek(calendars: [Calendar]): Promise<[Reminder]>
```

#### Parameters

**`calendars` `[Calendar]`**

Calendars to fetch reminders for. Defaults to all calendars.

#### Return value

**`Promise<[Reminder]>`**

Promise that provides the reminders when fulfilled.

<span id="completedduenextweek" class="api-anchor"></span>

### completedDueNextWeek(calendars)

Fetches completed reminders due next week.

```typescript
static completedDueNextWeek(calendars: [Calendar]): Promise<[Reminder]>
```

#### Parameters

**`calendars` `[Calendar]`**

Calendars to fetch reminders for. Defaults to all calendars.

#### Return value

**`Promise<[Reminder]>`**

Promise that provides the reminders when fulfilled.

<span id="completedduethisweek" class="api-anchor"></span>

### completedDueThisWeek(calendars)

Fetches completed reminders due this week.

```typescript
static completedDueThisWeek(calendars: [Calendar]): Promise<[Reminder]>
```

#### Parameters

**`calendars` `[Calendar]`**

Calendars to fetch reminders for. Defaults to all calendars.

#### Return value

**`Promise<[Reminder]>`**

Promise that provides the reminders when fulfilled.

<span id="completedduetoday" class="api-anchor"></span>

### completedDueToday(calendars)

Fetches completed reminders due today.

```typescript
static completedDueToday(calendars: [Calendar]): Promise<[Reminder]>
```

#### Parameters

**`calendars` `[Calendar]`**

Calendars to fetch reminders for. Defaults to all calendars.

#### Return value

**`Promise<[Reminder]>`**

Promise that provides the reminders when fulfilled.

<span id="completedduetomorrow" class="api-anchor"></span>

### completedDueTomorrow(calendars)

Fetches completed reminders due tomorrow.

```typescript
static completedDueTomorrow(calendars: [Calendar]): Promise<[Reminder]>
```

#### Parameters

**`calendars` `[Calendar]`**

Calendars to fetch reminders for. Defaults to all calendars.

#### Return value

**`Promise<[Reminder]>`**

Promise that provides the reminders when fulfilled.

<span id="completeddueyesterday" class="api-anchor"></span>

### completedDueYesterday(calendars)

Fetches completed reminders due yesterday.

```typescript
static completedDueYesterday(calendars: [Calendar]): Promise<[Reminder]>
```

#### Parameters

**`calendars` `[Calendar]`**

Calendars to fetch reminders for. Defaults to all calendars.

#### Return value

**`Promise<[Reminder]>`**

Promise that provides the reminders when fulfilled.

<span id="completedlastweek" class="api-anchor"></span>

### completedLastWeek(calendars)

Fetches reminders completed last week.

```typescript
static completedLastWeek(calendars: [Calendar]): Promise<[Reminder]>
```

Note that this does not take the due date into account. This will return all reminders that you have completed last week.

#### Parameters

**`calendars` `[Calendar]`**

Calendars to fetch reminders for. Defaults to all calendars.

#### Return value

**`Promise<[Reminder]>`**

Promise that provides the reminders when fulfilled.

<span id="completedthisweek" class="api-anchor"></span>

### completedThisWeek(calendars)

Fetches reminders completed this week.

```typescript
static completedThisWeek(calendars: [Calendar]): Promise<[Reminder]>
```

Note that this does not take the due date into account. This will return all reminders that you have completed this week.

#### Parameters

**`calendars` `[Calendar]`**

Calendars to fetch reminders for. Defaults to all calendars.

#### Return value

**`Promise<[Reminder]>`**

Promise that provides the reminders when fulfilled.

<span id="completedtoday" class="api-anchor"></span>

### completedToday(calendars)

Fetches reminders completed today.

```typescript
static completedToday(calendars: [Calendar]): Promise<[Reminder]>
```

Note that this does not take the due date into account. This will return all reminders that you have completed today.

#### Parameters

**`calendars` `[Calendar]`**

Calendars to fetch reminders for. Defaults to all calendars.

#### Return value

**`Promise<[Reminder]>`**

Promise that provides the reminders when fulfilled.

<span id="incompleteduebetween" class="api-anchor"></span>

### incompleteDueBetween(startDate, endDate, calendars)

Fetches incomplete reminders.

```typescript
static incompleteDueBetween(startDate: Date, endDate: Date, calendars: [Calendar]): Promise<[Reminder]>
```

Fetches reminders that are incomplete and that were due within the time interval constituted by the start and end dates.

#### Parameters

**`startDate` `Date`**



**`endDate` `Date`**



**`calendars` `[Calendar]`**

Calendars to fetch reminders for. Defaults to all calendars.

#### Return value

**`Promise<[Reminder]>`**

Promise that provides the reminders when fulfilled.

<span id="incompleteduelastweek" class="api-anchor"></span>

### incompleteDueLastWeek(calendars)

Fetches incomplete reminders due last week.

```typescript
static incompleteDueLastWeek(calendars: [Calendar]): Promise<[Reminder]>
```

#### Parameters

**`calendars` `[Calendar]`**

Calendars to fetch reminders for. Defaults to all calendars.

#### Return value

**`Promise<[Reminder]>`**

Promise that provides the reminders when fulfilled.

<span id="incompleteduenextweek" class="api-anchor"></span>

### incompleteDueNextWeek(calendars)

Fetches incomplete reminders due next week.

```typescript
static incompleteDueNextWeek(calendars: [Calendar]): Promise<[Reminder]>
```

#### Parameters

**`calendars` `[Calendar]`**

Calendars to fetch reminders for. Defaults to all calendars.

#### Return value

**`Promise<[Reminder]>`**

Promise that provides the reminders when fulfilled.

<span id="incompleteduethisweek" class="api-anchor"></span>

### incompleteDueThisWeek(calendars)

Fetches incomplete reminders due this week.

```typescript
static incompleteDueThisWeek(calendars: [Calendar]): Promise<[Reminder]>
```

#### Parameters

**`calendars` `[Calendar]`**

Calendars to fetch reminders for. Defaults to all calendars.

#### Return value

**`Promise<[Reminder]>`**

Promise that provides the reminders when fulfilled.

<span id="incompleteduetoday" class="api-anchor"></span>

### incompleteDueToday(calendars)

Fetches incomplete reminders due today.

```typescript
static incompleteDueToday(calendars: [Calendar]): Promise<[Reminder]>
```

#### Parameters

**`calendars` `[Calendar]`**

Calendars to fetch reminders for. Defaults to all calendars.

#### Return value

**`Promise<[Reminder]>`**

Promise that provides the reminders when fulfilled.

<span id="incompleteduetomorrow" class="api-anchor"></span>

### incompleteDueTomorrow(calendars)

Fetches incomplete reminders due tomorrow.

```typescript
static incompleteDueTomorrow(calendars: [Calendar]): Promise<[Reminder]>
```

#### Parameters

**`calendars` `[Calendar]`**

Calendars to fetch reminders for. Defaults to all calendars.

#### Return value

**`Promise<[Reminder]>`**

Promise that provides the reminders when fulfilled.

<span id="incompletedueyesterday" class="api-anchor"></span>

### incompleteDueYesterday(calendars)

Fetches incomplete reminders due yesterday.

```typescript
static incompleteDueYesterday(calendars: [Calendar]): Promise<[Reminder]>
```

#### Parameters

**`calendars` `[Calendar]`**

Calendars to fetch reminders for. Defaults to all calendars.

#### Return value

**`Promise<[Reminder]>`**

Promise that provides the reminders when fulfilled.

<span id="-remove" class="api-anchor"></span>

### remove()

Removes reminder from calendar.

```typescript
remove()
```

<span id="-removeallrecurrencerules" class="api-anchor"></span>

### removeAllRecurrenceRules()

Removes all recurrence rules.

```typescript
removeAllRecurrenceRules()
```

<span id="-save" class="api-anchor"></span>

### save()

Saves reminder.

```typescript
save()
```

Saves changes to a reminder, inserting it into the calendar if it is newly created.

<span id="scheduled" class="api-anchor"></span>

### scheduled(calendars)

Fetches the schedule of reminders.

```typescript
static scheduled(calendars: [Calendar]): Promise<[Reminder]>
```

The fetched result contains reminders that are due today and reminders that are overdue. This is similar to the reminders shown in the Reminders apps "Scheduled" list.
For performance reasons iOS limits fetched results to events within a four year timespan.

#### Parameters

**`calendars` `[Calendar]`**

Calendars to fetch reminders for. Defaults to all calendars.

#### Return value

**`Promise<[Reminder]>`**

Promise that provides the reminders when fulfilled.