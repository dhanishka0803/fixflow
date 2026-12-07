import csv
from pathlib import Path

LABELS = (
    "not_draining",
    "not_spinning",
    "loud_noise",
    "water_leak",
    "not_starting",
    "not_filling",
    "door_lock_issue",
    "vibration",
)

PHRASES = {
    "not_draining": [
        "The washer will not drain",
        "Water stays in the drum after the wash",
        "The washing machine leaves water inside",
        "The drain cycle never empties the tub",
        "My laundry is sitting in soapy water",
        "The machine stops with a full drum",
        "It is not pumping the used water out",
        "The washer takes forever to empty",
        "There is standing water after the cycle",
        "The clothes come out soaking because the water remains",
    ],
    "not_spinning": [
        "The washer will not spin",
        "The spin cycle does not turn the drum",
        "My clothes are still dripping wet at the end",
        "The drum fills but never reaches spin speed",
        "The washing machine skips the spin part",
        "It washes but leaves the load unspun",
        "The drum turns slowly instead of spinning",
        "The final spin does not start",
        "The laundry is heavy with water after the cycle",
        "The washer stops before spinning the clothes",
    ],
    "loud_noise": [
        "The washer makes a loud banging noise",
        "A grinding sound comes from the machine",
        "The washing machine squeals during a cycle",
        "There is a loud rattling from the drum",
        "My washer suddenly sounds much noisier",
        "A harsh clunk repeats while it washes",
        "The appliance makes a high pitched whine",
        "The machine is humming loudly and unevenly",
        "I hear a scraping noise when the drum turns",
        "The washer makes a strange thumping sound",
    ],
    "water_leak": [
        "Water is leaking onto the floor",
        "A puddle appears beside the washer",
        "The machine drips water during a wash",
        "There is a leak near the washing machine",
        "Water runs out from under the appliance",
        "The floor gets wet whenever the washer runs",
        "I see drops coming from the washer",
        "The laundry room has water around the machine",
        "The washer is leaking from somewhere underneath",
        "A small stream comes from the appliance",
    ],
    "not_starting": [
        "The washing machine will not start",
        "I press start but nothing happens",
        "The washer does not turn on for a cycle",
        "The machine stays idle after I press the button",
        "No wash begins when I select a program",
        "The start button seems to do nothing",
        "My washer refuses to begin the cycle",
        "The display is on but the wash will not start",
        "The appliance will not run when I try to start it",
        "Nothing happens after choosing a wash setting",
    ],
    "not_filling": [
        "The washer is not filling with water",
        "No water enters the drum at the start",
        "The washing machine stays empty during the wash",
        "It starts but the tub never fills",
        "The machine is not taking in any water",
        "The water level remains low throughout the cycle",
        "The washer pauses while waiting for water",
        "Only a little water comes into the appliance",
        "The drum does not get enough water to wash",
        "My machine begins a cycle without filling up",
    ],
    "door_lock_issue": [
        "The washer door will not lock",
        "The door latch does not engage",
        "The washing machine says the door is open",
        "The door will not unlock after the cycle",
        "I cannot open the washer door when it finishes",
        "The latch keeps clicking without locking",
        "The machine refuses to run because of the door",
        "The washer door stays stuck shut",
        "The door lock light keeps flashing",
        "The appliance cannot detect that its door is closed",
    ],
    "vibration": [
        "The washer shakes strongly during a spin",
        "The machine vibrates and moves across the floor",
        "The washing machine wobbles when it runs",
        "The appliance rocks from side to side",
        "The washer shakes more than it used to",
        "The floor vibrates when the drum turns",
        "The machine is unsteady during the cycle",
        "There is a lot of shaking when it spins",
        "The washer rattles against nearby cabinets",
        "The appliance vibrates enough to make items nearby move",
    ],
}

CONTEXTS = {
    "not_draining": [
        "It happens at the end of the cycle.",
        "I noticed it on today's load.",
        "The clothes are left in the water.",
        "It has happened on several washes.",
        "I can hear the cycle finish but the tub stays full.",
    ],
    "not_spinning": [
        "This happens at the end of the wash.",
        "It has happened more than once.",
        "The load comes out much wetter than usual.",
        "The other parts of the cycle seem normal.",
        "I noticed this with a regular sized load.",
    ],
    "loud_noise": [
        "I first noticed it during the last cycle.",
        "The sound is louder than it used to be.",
        "It happens while the drum is moving.",
        "The noise comes and goes through the wash.",
        "I stopped the cycle because it sounded unusual.",
    ],
    "water_leak": [
        "I noticed it during the last wash.",
        "The leak happens while the machine is running.",
        "It has happened more than once.",
        "The water is visible outside the appliance.",
        "I am concerned about the wet floor.",
    ],
    "not_starting": [
        "This began when I tried today's load.",
        "The cycle does not get underway.",
        "I have tried selecting a different program.",
        "The washer stays still after I press start.",
        "It used to work normally before this.",
    ],
    "not_filling": [
        "This happens near the start of the wash.",
        "The problem has happened on several cycles.",
        "The drum is still mostly dry after a few minutes.",
        "I noticed it with a normal load of clothes.",
        "The cycle waits but water does not come in.",
    ],
    "door_lock_issue": [
        "This happens when I try to begin a wash.",
        "The door does not behave as it usually does.",
        "I do not want to force it open.",
        "The issue has happened on several cycles.",
        "I noticed the problem after the last wash.",
    ],
    "vibration": [
        "It is most noticeable during the spin cycle.",
        "I noticed it on a normal load of laundry.",
        "The floor feels unsteady near the appliance.",
        "This has happened more than once.",
        "The shaking is stronger than before.",
    ],
}

MISSPELLINGS = {
    "not_draining": ("drain", "dran"),
    "not_spinning": ("spinning", "spinnding"),
    "loud_noise": ("noise", "noize"),
    "water_leak": ("leaking", "leeking"),
    "not_starting": ("starting", "startng"),
    "not_filling": ("filling", "filing"),
    "door_lock_issue": ("locking", "lockng"),
    "vibration": ("vibrates", "viberates"),
}


def generate_rows() -> list[tuple[str, str]]:
    rows = []
    for label in LABELS:
        for phrase_index, phrase in enumerate(PHRASES[label]):
            for context_index, context in enumerate(CONTEXTS[label]):
                sentence = f"{phrase}. {context}"
                if (phrase_index * len(CONTEXTS[label]) + context_index) % 7 == 0:
                    original, misspelled = MISSPELLINGS[label]
                    sentence = sentence.replace(original, misspelled, 1)
                rows.append((sentence, label))
    if len(rows) != 400 or len({text for text, _ in rows}) != 400:
        raise ValueError("The symptom dataset must contain 400 unique labelled sentences.")
    return rows


def main() -> None:
    output = Path(__file__).resolve().parent / "data" / "symptoms.csv"
    output.parent.mkdir(parents=True, exist_ok=True)
    with output.open("w", newline="", encoding="utf-8") as file:
        writer = csv.writer(file)
        writer.writerow(("text", "label"))
        writer.writerows(generate_rows())
    print(f"Wrote {len(generate_rows())} labelled sentences to {output}")


if __name__ == "__main__":
    main()
