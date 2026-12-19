"""
Shared invoice-letter PDF rendering — used by BOTH the authenticated
"Generate invoice PDF" button (InvoiceViewSet.generate_pdf in views/invoices.py)
and the public, token-gated PDF endpoint (PublicInvoicePdfView in
views/public.py). Extracted here so there is exactly ONE template to
maintain — if the letter wording/layout changes, both paths update
automatically.

This is a straight extraction of the html-building logic that used to
live as InvoiceViewSet._render_invoice_html — same signature, same
output. views/invoices.py's generate_pdf action should be updated to import and
call render_invoice_html(...) from here instead of calling
self._render_invoice_html(...), and its own copy of the method can be
deleted once that's done.
"""
import base64
import os
from decimal import Decimal

from django.conf import settings

from .tax import tax_on


def _join_amharic_list(items):
    """'A' / 'A እና B' / 'A, B እና C' — Amharic-style list joining."""
    items = [str(i) for i in items]
    if not items:
        return ""
    if len(items) == 1:
        return items[0]
    if len(items) == 2:
        return f"{items[0]} እና {items[1]}"
    return ", ".join(items[:-1]) + f" እና {items[-1]}"


# Lot spreadsheet columns (case-insensitive) that may hold the product / item name.
# Edit this tuple if your sheets use another header, e.g. add 'item description'.
PRODUCT_NAME_KEYS = ('item', 'item name', 'product', 'product name', 'description', 'lot name', 'title')


def product_names(lots):
    """Distinct product names found in the lots' extra spreadsheet columns, Amharic-joined."""
    seen = []
    for lot in lots:
        extra = {str(k).strip().lower(): v for k, v in (lot.extraFields or {}).items()}
        for key in PRODUCT_NAME_KEYS:
            value = str(extra.get(key) or '').strip()
            if value:
                if value not in seen:
                    seen.append(value)
                break
    return _join_amharic_list(seen)


def _pct(value):
    """Decimal('15.00') -> '15', Decimal('0.95') -> '0.95' (no exponent notation)."""
    return f"{Decimal(str(value)).normalize():f}"


def load_invoice_images():
    """
    Loads the fixed logo/stamp/signature/footer/watermark images used on
    every invoice letter, base64-encoded for inline embedding in the PDF
    HTML. Missing files degrade gracefully to an empty string rather than
    raising, matching the original behavior.
    """
    images = {}
    static_dir = os.path.join(settings.BASE_DIR, 'invoices', 'static')
    for filename, key in [
        ('logo.png', 'logo'), ('stamp.png', 'stamp'),
        ('signature.png', 'signature'), ('footer.png', 'footer'),
        ('watermark.png', 'watermark'),
    ]:
        filepath = os.path.join(static_dir, filename)
        images[key] = ''
        if os.path.exists(filepath):
            with open(filepath, 'rb') as f:
                images[key] = base64.b64encode(f.read()).decode('utf-8')
    return images


def render_invoice_html(
    invoice, auction_ref_number, images,
    amount_in_words='', fee_in_words='', office_address='',
    total_amount_override=None, fee_amount_override=None,
    bank_account_override='', paragraph1_override='', paragraph2_override='',
):
    """
    Builds the full HTML string for the invoice letter. Pass invoice.lots
    already prefetched if possible to avoid an extra query. Overrides let
    the authenticated "Generate PDF" flow apply staff edits (fee %, custom
    wording) at generation time; the public endpoint calls this with no
    overrides, using whatever is currently saved on the invoice.
    """
    winner = invoice.winner
    display_name = winner.bidderNameAmharic or winner.bidderName
    lots = list(invoice.lots.all())

    total_amount = (
        Decimal(str(total_amount_override))
        if total_amount_override not in (None, '')
        else sum((lot.winningAmount for lot in lots), Decimal('0.00'))
    )
    total_fee = (
        Decimal(str(fee_amount_override))
        if fee_amount_override not in (None, '')
        else sum((lot.lotFee for lot in lots), Decimal('0.00'))
    )
    fee_percentage = lots[0].feePercentage.normalize() if lots else Decimal('0')
    auction_name = lots[0].auctionName if lots else ''
    lot_numbers = _join_amharic_list([lot.lotNumber for lot in lots])
    bank_account = bank_account_override or "1000547266289"

    company_name = invoice.importBatch.companyName if invoice.importBatch else ''
    batch_name = invoice.importBatch.batchName if invoice.importBatch else ''
    products = product_names(lots)
    vat_rate = Decimal(str(invoice.vatRate or 0))
    wht_rate = Decimal(str(invoice.withholdingRate or 0))
    vat_amount = tax_on(total_fee, vat_rate)
    payable_amount = total_fee + vat_amount
    is_company = bool((winner.companyName or '').strip())
    stamp_html = (
        f'<img class="stamp-img" src="data:image/png;base64,{images["stamp"]}">'
        if images.get('stamp') else ''
    )
    signature_html = (
        f'<img class="sign-img" src="data:image/png;base64,{images["signature"]}">'
        if images.get('signature') else ''
    )

    if paragraph1_override:
        paragraph1 = paragraph1_override
    else:
        amount_words_part = f" ({amount_in_words})" if amount_in_words else ""
        fee_words_part = f" ({fee_in_words})" if fee_in_words else ""
        head = (f"የ{company_name} " if company_name else "") + (f"በ{batch_name} " if batch_name else "")
        ref_part = f" (የጨረታ ቁጥር {auction_ref_number})" if auction_ref_number else ""
        product_part = f" {products}" if products else ""
        if vat_rate > 0:
            fee_clause = f"{_pct(fee_percentage)}% (processing fee) እና {_pct(vat_rate)}% ቫትን ጨምሮ ብር {payable_amount:,.2f}"
        else:  # invoices created before VAT was switched on
            fee_clause = f"{_pct(fee_percentage)}% (processing fee) ብር {total_fee:,.2f}"
        paragraph1 = (
            f"{head}የተለያዩ ዕቃዎችን በጨረታ አወዳድሮ ለመሸጥ ባወጣው ጨረታ{ref_part} ተሳትፈው በሎት ቁጥር {lot_numbers}{product_part} "
            f"የተጠቀሱትን ለመግዛት ባቀረቡት ጠቅላላ ዋጋ ብር {total_amount:,.2f}{amount_words_part} ሲሆን "
            f"የንብረቶቹን ርክክብ መመሪያ ተመልክተው ከተረከቡ በኋላ ከአሸነፉበት ዋጋ ላይ የሚታሰብ {fee_clause}{fee_words_part} "
            f"ለአክሽን ኢትዮጵያ የሚከፍሉ ይሆናል፡፡"
        )
        if is_company and wht_rate > 0:
            paragraph1 += (
                f" የቫት ተመዝጋቢ ከሆናቹ {_pct(wht_rate)}% ከተከፋይ ላይ ተቀናሽ አድርጋቹ እንድታስገቡ "
                f"እና ከተከፋይ ላይ ተቀናሽ ይደረጋቹበትን ደረሰኝ ቆርጣቹ እንድትልኩ እናሳስባለን።"
            )

    if paragraph2_override:
        paragraph2 = paragraph2_override
    else:
        default_address = "ቦሌ አትላስ ከአውሮፓ ዩኒየን ዝቅ ብሎ ከለላ ህንጻ 3ኛ ፎቅ ቢሮ ቁጥር 301"
        address_text = office_address or default_address
        paragraph2 = f"ስለሆነም በኢትዮጵያ ንግድ ባንክ የሂሳብ ቁጥር {bank_account} ገቢ በማድረግ {address_text} በአካል በመገኘት ደረሰኝ እንዲያስገቡ እንጠይቃለን፡፡"

    return f"""
    <!DOCTYPE html>
    <html>
    <head>
        <meta charset="UTF-8">
        <style>
            @page {{ size: A4; margin: 0; }}
            body {{ font-family: 'Noto Sans Ethiopic', sans-serif; font-size: 16.5px; color: #111; margin: 0; padding: 45px 55px 0 55px; }}
            .header {{ display: flex; justify-content: space-between; align-items: flex-start; }}
            .logo img {{ width: 240px; }}
            .ref-block {{ text-align: right; font-size: 14.5px; }}
            .ref-block div {{ margin-bottom: 6px; }}
            .ref-block .val {{ text-decoration: underline; }}
            hr.rule {{ border: none; border-top: 1px solid #999; margin: 12px 0 30px 0; }}
            .salutation {{ margin: 0 0 15px 0; font-size: 14.5px; }}
            .subject {{ text-align: center; font-weight: bold; text-decoration: underline; margin: 20px 0; font-size: 14.5px; }}
            .body-text {{ text-align: justify; line-height: 2.1; font-size: 14.5px; margin-bottom: 18px; }}
            .closing-row {{ display: flex; justify-content: flex-end; align-items: flex-end; margin-top: 22px; page-break-inside: avoid; position: relative; }}
            .stamp-img {{ width: 36mm; position: absolute; left: 50%; top: 0; z-index: 1; opacity: 0.92; transform: translateX(-50%) rotate(-6deg); }}
            .sign-block {{ position: relative; z-index: 2; text-align: center; font-size: 14.5px; line-height: 1.5; margin-right: 6mm; }}
            .sign-img {{ width: 20mm; display: block; margin: 2px auto; }}
            .sign-name {{ font-weight: bold; }}
            .sign-dept {{ margin-top: 8px; }}
            .watermark {{ position: fixed; left: 25%; top: 50%; transform: translate(-50%, -25%); opacity: 0.3; z-index: -1; width: 900px; }}
            .footer-band {{ position: fixed; bottom: 0; left: 0; width: 100%; }}
            .footer-band img {{ width: 100%; display: block; }}
        </style>
    </head>
    <body>
        <img class="watermark" src="data:image/png;base64,{images['watermark']}">
        <div class="header">
            <div class="logo"><img src="data:image/png;base64,{images['logo']}"></div>
            <div class="ref-block">
                <div>ቀን: <span class="val">{invoice.invoiceDate.strftime('%d/%m/%Y')}</span></div>
                <div>ቁጥር: <span class="val">{invoice.invoiceNumber}</span></div>
            </div>
        </div>
        <hr class="rule">
        <div class="salutation">
            <div>ለ {display_name}</div>
            <div>ባሉበት</div>
        </div>
        <div class="subject">ጉዳይ፡- የጨረታ ፕሮሰሲንግ ክፍያ እንዲከፍሉ ስለማሳወቅ</div>
        <div class="body-text">{paragraph1}</div>
        <div class="body-text">{paragraph2}</div>
        <div class="body-text">ማሳሰቢያ፡- ለጨረታ መወዳደሪያ ያስያዙት ሲ.ፒ.ኦ ተመላሽ የሚደረገው ፕሮሰሲንግ ክፍያ መከፈላችሁ ከተረጋገጠ በኋላ ነው፡፡</div>
        <div class="closing-row">
            {stamp_html}
            <div class="sign-block">
                <div>ከሰላምታ ጋር</div>
                {signature_html}
                <div class="sign-name">ሕዝቅኤል አየነው</div>
                <div class="sign-dept">የደንበኞች አስተዳደር</div>
            </div>
        </div>
        <div class="footer-band"><img src="data:image/png;base64,{images['footer']}"></div>
    </body>
    </html>
    """