from datetime import date
from typing import Literal, Optional

from pydantic import BaseModel, Field

DayCloseAmountField = Literal[
    "total_sales",
    "cash_sales",
    "upi_sales",
    "card_sales",
    "khata_credit_sales",
    "total_expenses",
    "opening_cash_float",
    "expected_cash_in_drawer",
    "actual_cash_counted",
    "cash_discrepancy",
]


class DayCloseCreate(BaseModel):
    business_date: date
    actual_cash_counted: float = Field(ge=0, allow_inf_nan=False)
    opening_cash_float: float = Field(default=0.0, ge=0, allow_inf_nan=False)
    notes: Optional[str] = None
