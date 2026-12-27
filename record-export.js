// CSV and JSON downloads use the same rows, field names and order.
// [Sync] Serialize the selected columns in a consistent CSV order.
export function recordsCsv(rows, columns = Object.keys(rows[0] || {})) {
  // [Sync] Quote CSV fields and guard text against spreadsheet formula interpretation.
  function cell(value) {
    let text = value == null ? '' : typeof value === 'object' ? JSON.stringify(value) : String(value);
    if (typeof value !== 'number' && /^\s*[=+@-]/.test(text)) text = "'"+text;
    return '"'+text.replaceAll('"','""')+'"';
  }
  return [columns.join(','),...rows.map(row=>columns.map(key=>cell(row[key])).join(','))].join('\r\n');
}
// ○ Supporting | Convert records to CSV and escape special characters in cells.
