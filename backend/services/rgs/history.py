from datetime import date


def snapshot_date(data_date: date | None, uploaded: date) -> date:
    return data_date or uploaded
