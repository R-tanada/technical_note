import unittest
from tools.link_note_copy import link_table_settings


class TableExportTests(unittest.TestCase):
    def test_match_only_configured_table(self):
        table = "| x | y |\n| --- | :---: |\n| 1 | 2 |"
        source = "~~~\n" + table + "\n~~~\n\n" + table + '\n\n<!-- table-config: {"widths":[120,200]} -->\n' + table
        html = "<table><thead></thead></table>"
        result = link_table_settings(html * 2, source)
        self.assertTrue(result.startswith(html + '<table data-note-table="'))
        self.assertEqual(result.count("data-note-table"), 1)
        self.assertNotIn("jspreadsheet", result)
        self.assertEqual(link_table_settings(html, source), html)

    def test_skip_invalid_data(self):
        html = "<table><thead></thead></table>"
        self.assertEqual(link_table_settings(html, "<!-- table-config: {bad} -->\n| x |\n| --- |"), html)
