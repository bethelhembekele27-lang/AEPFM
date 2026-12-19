from django.db.models import Prefetch

from invoices.models import Payment

REVIEWED_STATUSES = ['manager_approved', 'manager_rejected']


def with_list_relations(qs):
    """Everything InvoiceListSerializer reads, loaded in a fixed number of queries."""
    return qs.select_related('winner', 'importBatch', 'salesDocumentIssuedBy').prefetch_related(
        'lots',
        Prefetch(
            'payments',
            queryset=Payment.objects.filter(
                verificationStatus__in=REVIEWED_STATUSES,
            ).order_by('-managerVerifiedDate'),
            to_attr='reviewed_payments',
        ),
    )
