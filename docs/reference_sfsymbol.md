---
title: SFSymbol
description: Representation of a SF symbol.
---

Representation of a SF symbol.

SF symbols are Apple's configurable icons that are designed to look great with the San Francisco font.

Symbols are referenced by their name. You can find the symbol names in <a href="https://developer.apple.com/sf-symbols/">Apple's SF Symbols app for macOS</a>. You can also browse symbol names in the <a href="https://apps.apple.com/us/app/sf-symbols-browser/id1491161336">SF Symbols Browser</a> and <a href="https://apps.apple.com/us/app/san-fransymbols/id1504761986">San Fransymbols</a> apps for iOS.

## Properties

### image

Convert the symbol to an image.

```typescript
image: Image
```

Read-only.

## Methods

<span id="-applyblackweight" class="api-anchor"></span>

### applyBlackWeight()

Configures the symbol to use an black weight.

```typescript
applyBlackWeight()
```

<span id="-applyboldweight" class="api-anchor"></span>

### applyBoldWeight()

Configures the symbol to use an bold weight.

```typescript
applyBoldWeight()
```

<span id="-applyfont" class="api-anchor"></span>

### applyFont(font)

Configures the symbol with the specified font information.

```typescript
applyFont(font: Font)
```

#### Parameters

**`font` `Font`**



<span id="-applyheavyweight" class="api-anchor"></span>

### applyHeavyWeight()

Configures the symbol to use an heavy weight.

```typescript
applyHeavyWeight()
```

<span id="-applylightweight" class="api-anchor"></span>

### applyLightWeight()

Configures the symbol to use an light weight.

```typescript
applyLightWeight()
```

<span id="-applymediumweight" class="api-anchor"></span>

### applyMediumWeight()

Configures the symbol to use an medium weight.

```typescript
applyMediumWeight()
```

<span id="-applyregularweight" class="api-anchor"></span>

### applyRegularWeight()

Configures the symbol to use an regular weight.

```typescript
applyRegularWeight()
```

<span id="-applysemiboldweight" class="api-anchor"></span>

### applySemiboldWeight()

Configures the symbol to use an semibold weight.

```typescript
applySemiboldWeight()
```

<span id="-applythinweight" class="api-anchor"></span>

### applyThinWeight()

Configures the symbol to use an thin weight.

```typescript
applyThinWeight()
```

<span id="-applyultralightweight" class="api-anchor"></span>

### applyUltraLightWeight()

Configures the symbol to use an ultra light weight.

```typescript
applyUltraLightWeight()
```

<span id="named" class="api-anchor"></span>

### named(symbolName)

Constructs a SF symbol.

```typescript
static named(symbolName: string): SFSymbol
```

SF symbols are Apple's configurable icons that are designed to look great with the San Francisco font.

Symbols are referenced by their name. You can find the symbol names in <a href="https://developer.apple.com/sf-symbols/">Apple's SF Symbols app for macOS</a>. You can also browse symbol names in the <a href="https://apps.apple.com/us/app/sf-symbols-browser/id1491161336">SF Symbols Browser</a> and <a href="https://apps.apple.com/us/app/san-fransymbols/id1504761986">San Fransymbols</a> apps for iOS.

#### Parameters

**`symbolName` `string`**

Name of the symbol.

#### Return value

**`SFSymbol`**

Constructed SF symbol or null if no symbol with the name exists.