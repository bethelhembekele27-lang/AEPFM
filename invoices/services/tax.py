"""Pure tax helpers (no Django imports) so models, serializers and PDF code can share them."""
from decimal import Decimal, ROUND_HALF_UP

CENT = Decimal('0.01')


def tax_on(base, rate):
    """base * rate% rounded half-up to 2 decimals. Safe with None / strings."""
    base = Decimal(str(base or 0))
    rate = Decimal(str(rate or 0))
    return (base * rate / Decimal('100')).quantize(CENT, rounding=ROUND_HALF_UP)
