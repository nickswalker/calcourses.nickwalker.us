import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "bin"))
from measurer_names import canonical_measurers, find_undecided_lookalikes, load_names


class MeasurerNameTests(unittest.TestCase):
    aliases = {"Bernie Conway": "Bernard Conway"}

    def test_aliases_and_whitespace_are_normalized(self):
        self.assertEqual(
            canonical_measurers("Michael  Conway; Bernie Conway", self.aliases),
            "Michael Conway; Bernard Conway")

    def test_variants_on_one_course_are_credited_once(self):
        self.assertEqual(
            canonical_measurers("Bernie Conway; Bernard Conway", self.aliases),
            "Bernard Conway")

    def test_empty_credit(self):
        self.assertEqual(canonical_measurers("", self.aliases), "")

    def test_lookalikes_need_a_decision(self):
        names = ["Bob Smith", "Robert Smith", "Marcel LaMontagne", "Monique LaMontagne"]
        self.assertEqual(
            find_undecided_lookalikes(names, {}, set()),
            [("Bob Smith", 1, "Robert Smith", 1)])
        self.assertEqual(
            find_undecided_lookalikes(names, {}, {frozenset(("Bob Smith", "Robert Smith"))}), [])

    def test_published_names_file_is_consistent(self):
        aliases, distinct = load_names()
        self.assertFalse([pair for pair in distinct if pair & aliases.keys()])


if __name__ == "__main__":
    unittest.main()
