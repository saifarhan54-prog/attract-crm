import csv
import io

from app.intake import Enquiry, intake

COLUMNS = list(Enquiry.model_fields)
REQUIRED = {name for name, field in Enquiry.model_fields.items() if field.is_required()}
MAX_BYTES = 2 * 1024 * 1024
MAX_ROWS = 1000


def read_rows(content):
    if len(content) > MAX_BYTES:
        raise ValueError("Maximum file size is 2 MiB")
    try:
        reader = csv.reader(
            io.StringIO(content.decode("utf-8-sig"), newline=""), strict=True
        )
        header = next(reader, [])
        if (
            not REQUIRED.issubset(header)
            or len(set(header)) != len(header)
            or set(header) - set(COLUMNS)
        ):
            raise ValueError(
                "Use the template headers. Required: " + ", ".join(sorted(REQUIRED))
            )
        rows = []
        for index, values in enumerate(reader, 2):
            if len(rows) >= MAX_ROWS:
                raise ValueError("Maximum 1,000 data rows")
            rows.append(
                (
                    index,
                    dict(zip(header, values)) if len(values) == len(header) else None,
                )
            )
    except (UnicodeDecodeError, csv.Error) as exc:
        raise ValueError("Malformed file. Use UTF-8 CSV with balanced quotes.") from exc
    if not rows:
        raise ValueError("Add at least one data row")
    return rows


def import_rows(db, content, batch):
    rows = read_rows(content)
    report = dict(total=len(rows), new=0, merged=0, invalid=0, conflict=0, errors=[])
    for number, row in rows:
        if row is None:
            result = {
                "result": "invalid",
                "message": "Column count differs from header",
            }
        else:
            with db.begin():
                result = intake(db, row, "csv", f"{batch}:{number}")
        report[result["result"]] += 1
        if result["result"] in ("conflict", "invalid"):
            report["errors"].append({"row": number, **result})
    return report


def render_csv(columns, rows):
    buffer = io.StringIO(newline="")
    writer = csv.writer(buffer, quoting=csv.QUOTE_ALL)
    writer.writerow(columns)
    for row in rows:
        cells = []
        for field in columns:
            value = str(row.get(field) or "")
            if value.lstrip().startswith(("=", "+", "-", "@")) or value.startswith(
                ("\t", "\r", "\n")
            ):
                value = "'" + value
            cells.append(value)
        writer.writerow(cells)
    return buffer.getvalue()
