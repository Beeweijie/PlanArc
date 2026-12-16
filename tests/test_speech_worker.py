from unittest import TestCase

from backend.meetings.speech_worker import repair_silent_leads


class WordTimingTests(TestCase):
    def setUp(self):
        self.turns = [
            dict(start=0, end=1, text="Anything else?"),
            dict(start=1, end=2, text="Please"),
            dict(start=2.8, end=4, text="include me."),
        ]
        self.audio = [0.] * 64000
        self.audio[41600] = .3

    def test_zero_energy_word_does_not_form_a_spurious_speaker(self):
        self.audio[21600] = .05  # residual sound from the end of the question
        repair_silent_leads(self.audio, self.turns)
        self.assertEqual(len(self.turns), 2)
        self.assertEqual(self.turns[1]["text"], "Please include me.")
        self.assertAlmostEqual(self.turns[1]["start"], 2.52)

    def test_keep_audible_word_and_standalone_replies(self):
        self.audio[24000] = .2
        repair_silent_leads(self.audio, self.turns)
        self.assertEqual(len(self.turns), 3)
        self.audio[24000] = 0.
        self.turns[1]["text"] = "Yes."
        repair_silent_leads(self.audio, self.turns)
        self.assertEqual(len(self.turns), 3)
