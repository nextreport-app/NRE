import importlib.util
from pathlib import Path
import unittest

path = Path(__file__).resolve().parent.parent / 'hostinger-apply-additional-routines.py'
spec = importlib.util.spec_from_file_location('reporting_migration', path)
helper = importlib.util.module_from_spec(spec)
spec.loader.exec_module(helper)


class AdditionalRoutinesMigrationTests(unittest.TestCase):
    def test_only_the_reviewed_additive_migration_can_be_pending(self):
        applied = [{'migration_name': 'old', 'finished_at': 'done', 'rolled_back_at': None}]
        self.assertTrue(helper.validate_pending(applied, ['old', helper.MIGRATION], 'checksum'))
        with self.assertRaisesRegex(RuntimeError, 'Other migrations'):
            helper.validate_pending(applied, ['old', helper.MIGRATION, 'unreviewed'], 'checksum')

    def test_failed_or_newer_database_history_blocks_application(self):
        with self.assertRaisesRegex(RuntimeError, 'earlier migration'):
            helper.validate_pending([{'migration_name': 'old', 'finished_at': None, 'rolled_back_at': None}], ['old', helper.MIGRATION], 'checksum')
        with self.assertRaisesRegex(RuntimeError, 'absent'):
            helper.validate_pending([{'migration_name': 'future', 'finished_at': 'done', 'rolled_back_at': None}], [helper.MIGRATION], 'checksum')

    def test_legacy_email_record_requires_the_exact_canonical_guard_and_column(self):
        applied = [
            {'migration_name': helper.LEGACY_EMAIL_MIGRATION, 'finished_at': 'done', 'rolled_back_at': None, 'checksum': 'legacy'},
            {'migration_name': helper.EMAIL_GUARD_MIGRATION, 'finished_at': 'done', 'rolled_back_at': None, 'checksum': 'canonical'},
        ]
        folders = [helper.EMAIL_GUARD_MIGRATION, helper.MIGRATION]
        column = {'data_type': 'integer', 'is_nullable': 'NO', 'column_default': '0'}
        options = {'email_column': column, 'email_guard_checksum': 'canonical'}
        self.assertTrue(helper.validate_pending(applied, folders, 'desk', **options))
        for invalid in [dict(column, data_type='bigint'), dict(column, is_nullable='YES'), dict(column, column_default='1'), None]:
            with self.assertRaisesRegex(RuntimeError, 'Legacy email-count migration needs review'):
                helper.validate_pending(applied, folders, 'desk', **dict(options, email_column=invalid))
        with self.assertRaisesRegex(RuntimeError, 'Legacy email-count migration needs review'):
            helper.validate_pending(applied, folders, 'desk', **dict(options, email_guard_checksum='changed'))
        with self.assertRaisesRegex(RuntimeError, 'Legacy email-count migration needs review'):
            helper.validate_pending(applied[:1], folders, 'desk', **options)
        with self.assertRaisesRegex(RuntimeError, 'absent.*unexpected'):
            helper.validate_pending(applied + [{'migration_name':'unexpected','finished_at':'done','rolled_back_at':None}], folders, 'desk', **options)
        with self.assertRaisesRegex(RuntimeError, 'Other migrations'):
            helper.validate_pending(applied, folders + ['unreviewed'], 'desk', **options)

    def test_failure_output_is_specific_without_exposing_arbitrary_errors(self):
        self.assertEqual(helper.failure_reason(RuntimeError('password=private')), 'RuntimeError')
        self.assertEqual(helper.failure_reason(helper.PreparationError('Dependency check failed.')), 'Dependency check failed.')
        self.assertEqual(helper.migration_names(['20261218090000_reporting_desk', 'password=private']), '20261218090000_reporting_desk, [unrecognized name]')
        with self.assertRaisesRegex(RuntimeError, 'Pending:.*unreviewed'):
            helper.validate_pending([], [helper.MIGRATION, 'unreviewed'], 'expected')

    def test_retry_is_read_only_when_the_matching_migration_already_exists(self):
        row = {'migration_name': helper.MIGRATION, 'finished_at': 'done', 'rolled_back_at': None, 'checksum': 'expected'}
        self.assertFalse(helper.validate_pending([row], [helper.MIGRATION], 'expected'))
        with self.assertRaisesRegex(RuntimeError, 'checksum'):
            helper.validate_pending([row], [helper.MIGRATION], 'different')


if __name__ == '__main__':
    unittest.main()
