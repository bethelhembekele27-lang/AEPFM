from django.db import migrations

KEY = 'upload_payment_proof'


def add_privilege(apps, schema_editor):
    Role = apps.get_model('invoices', 'Role')
    StaffProfile = apps.get_model('invoices', 'StaffProfile')
    for role in Role.objects.filter(name='Auction Manager'):
        if KEY not in (role.defaultPrivileges or []):
            role.defaultPrivileges = [*(role.defaultPrivileges or []), KEY]
            role.save(update_fields=['defaultPrivileges'])
        for profile in StaffProfile.objects.filter(role=role):
            if KEY not in (profile.privileges or []):
                profile.privileges = [*(profile.privileges or []), KEY]
                profile.save(update_fields=['privileges'])


def remove_privilege(apps, schema_editor):
    Role = apps.get_model('invoices', 'Role')
    StaffProfile = apps.get_model('invoices', 'StaffProfile')
    for role in Role.objects.filter(name='Auction Manager'):
        role.defaultPrivileges = [p for p in (role.defaultPrivileges or []) if p != KEY]
        role.save(update_fields=['defaultPrivileges'])
        for profile in StaffProfile.objects.filter(role=role):
            profile.privileges = [p for p in (profile.privileges or []) if p != KEY]
            profile.save(update_fields=['privileges'])


class Migration(migrations.Migration):

    dependencies = [
        ('invoices', '0052_payment_uploadedby'),
    ]

    operations = [migrations.RunPython(add_privilege, remove_privilege)]
