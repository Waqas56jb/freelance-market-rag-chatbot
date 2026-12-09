/* Table in a scrolling frame.
   columns: [{ label, cell: (row) => node, className? ("num", "q", "nowrap", "actions") }]
   onRowClick makes rows clickable with the mouse and with Enter. */
export default function DataTable({ columns, rows, empty, onRowClick }) {
  function rowProps(row) {
    if (!onRowClick) return {};
    return {
      className: "is-click",
      tabIndex: 0,
      onClick: () => onRowClick(row),
      onKeyDown: (e) => {
        if (e.key === "Enter") onRowClick(row);
      },
    };
  }

  return (
    <div className="tablewrap">
      <table>
        <thead>
          <tr>
            {columns.map((col, i) => (
              <th key={i} className={col.className === "num" ? "num" : undefined}>{col.label}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.length === 0 && empty ? (
            <tr><td colSpan={columns.length} className="empty">{empty}</td></tr>
          ) : (
            rows.map((row, r) => (
              <tr key={row.id ?? r} {...rowProps(row)}>
                {columns.map((col, i) => (
                  <td key={i} className={col.className}>{col.cell(row)}</td>
                ))}
              </tr>
            ))
          )}
        </tbody>
      </table>
    </div>
  );
}
