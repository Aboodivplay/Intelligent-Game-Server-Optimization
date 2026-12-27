// CSV and JSON downloads use the same rows, field names and order.
// [Sync] Serialize the selected columns in a consistent CSV order.
export function recordsCsv(rows, columns = Object.keys(rows[0] || {})) {
  // [Sync] Quote CSV fields and guard text against spreadsheet formula interpretation.
  function cell(value) {
    // Set text to “” when value equals null, otherwise JSON.stringify(value) when the runtime type of value equals (same type and value) “object”, otherwise String(value).
    let text = value == null ? '' : typeof value === 'object' ? JSON.stringify(value) : String(value);
    // Run this branch if the runtime type of value differs in type or value from “number” and /^\s*[=+@-]/.test(text). Set text to “'” plus text.
    if (typeof value !== 'number' && /^\s*[=+@-]/.test(text)) text = "'"+text;
    return '"'+text.replaceAll('"','""')+'"';  // Return “"” plus text.replaceAll(“"”, “""”) plus “"” to the caller.
  }  // End this block in cell().
  return [columns.join(','),...rows.map(row=>columns.map(key=>cell(row[key])).join(','))].join('\r\n');  // Return list.join(“”) to the caller.
}  // End this block in cell().
// ○ Supporting | Convert records to CSV and escape special characters in cells.
