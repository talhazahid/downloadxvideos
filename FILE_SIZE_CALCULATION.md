# File Size Calculation - SaveVideoz

## Overview
This document explains how file sizes are calculated and displayed across the SaveVideoz application.

## Size Calculation Standards

### Binary (1024-based) Calculation
All file sizes in SaveVideoz use the **binary** (base-1024) calculation, NOT decimal (base-1000):

```
1 KB = 1,024 Bytes
1 MB = 1,024 KB = 1,048,576 Bytes
1 GB = 1,024 MB = 1,073,741,824 Bytes
```

### Formula
```
Size in MB = Bytes / (1024 × 1024)
Size in GB = Bytes / (1024 × 1024 × 1024)
```

## File Size Display Across the App

### 1. Download Response (`/api/video/download`)
```javascript
// server.js - Line 2160
size: formatFileSize(fileStats.size)

// formatFileSize() function - Line ~410
// Returns: "1.97 MB", "2.1 GB", etc.
// Precision: 1 decimal place
// Example: 2,066,009 bytes → "1.97 MB"
```

### 2. Stats API (`/api/stats`)
```javascript
// stats.js - Line 93
size_mb: (sizeBytes / (1024 * 1024)).toFixed(2)

// Returns JSON with:
// - size_bytes: raw bytes (2066009)
// - size_mb: "1.97" (2 decimal places)
// Precision: 2 decimal places
```

### 3. Stats Page (`/stats`)
```javascript
// stats.html - Line 477
// For platforms: parseFloat(sizeMB).toFixed(1) + ' MB'
// Returns: "1.97 MB" (1 decimal place)

// For totals: parseFloat(sizeMB).toFixed(1)
// Returns: "2.0 MB" (1 decimal place)
```

## Example Calculation

**File Size:** 2,066,009 bytes

### Download Response
```
formatFileSize(2066009)
= (2066009 / 1024 / 1024).toFixed(1)
= 1.9699... MB
= "1.97 MB" ✓
```

### Stats Storage
```
size_mb: (2066009 / 1024 / 1024).toFixed(2)
= 1.9699... MB
= "1.97" ✓
```

### Stats Display
```
parseFloat("1.97").toFixed(1) + " MB"
= "1.97 MB" ✓ (displayed as 1 decimal, but value is 1.97)
```

## Precision Standards

| Location | Precision | Example | Notes |
|----------|-----------|---------|-------|
| Download Response | 1 decimal | "1.97 MB" | `formatFileSize()` |
| Stats API (JSON) | 2 decimals | "1.97" | Raw calculation |
| Stats Page (MB) | 1 decimal | "1.97 MB" | Displayed in UI |
| Stats Page (GB) | 2 decimals | "0.002 GB" | Displayed in UI |
| Total Size Card | 1 decimal | "2.0 MB" | Rounded for display |

## Consistency Assurance

Both the **download response** and **stats tracking** use the **exact same byte value** (`fileStats.size`):

```javascript
// Download Response (server.js:2160)
size: formatFileSize(fileStats.size),  // "1.97 MB"
size_bytes: fileStats.size,            // 2066009

// Stats Tracking (server.js:2170)
stats.trackDownload(platform.toLowerCase(), fileStats.size)
// Stores: fileStats.size (2066009 bytes)
```

Then in stats.js:
```javascript
size_mb: (sizeBytes / (1024 * 1024)).toFixed(2)
// = 2066009 / 1048576
// = 1.9699 MB
// = "1.97"
```

## Why Discrepancies Might Appear

### Scenario 1: Different Browsers
Some browsers may display the download information differently in their native download UI vs. the API response.

### Scenario 2: Decimal vs Binary
If comparing with file explorer (which may use decimal 1000-based):
- **Binary (Our system):** 2,066,009 ÷ 1,048,576 = 1.97 MB
- **Decimal (Some file explorers):** 2,066,009 ÷ 1,000,000 = 2.07 MB

### Scenario 3: Multiple Downloads
If stats shows a different total, you may have downloaded multiple files:
- 2 files of ~1 MB each = ~2 MB total
- Example: 1.97 MB + 1.97 MB = 3.94 MB total

## Rounding Rules

- **Download Response:** Round to 1 decimal place
- **Stats API MB:** Keep 2 decimal places
- **Stats Page Display:** Round to 1 decimal place for MB, 2 for GB
- **Total Size:** Round to 1 decimal for readability

## Verification

To verify file size consistency:

1. **Get actual bytes:**
   ```
   GET /api/stats
   → total_size_bytes: 2066009
   ```

2. **Manual calculation:**
   ```
   2066009 / 1024 / 1024 = 1.9699 MB
   ```

3. **Compare with display:**
   ```
   Expected: 1.97 MB (rounded)
   Actual: Check stats page
   ```

---

**Last Updated:** October 30, 2025
**Document Version:** 1.0
