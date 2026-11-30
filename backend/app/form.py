"""Letter details by voice: name, village, Aadhaar last 4 digits and phone.

Speech recognition gets names and numbers wrong more often than ordinary answers, so nothing here is trusted
silently: the page always shows the value, reads it back and lets her confirm, re-record or type it.
Values are never stored on the server or written to the log.
"""
import unicodedata

from . import content, understand

FIELDS = ("name", "village", "aadhaar4", "phone")
DIGIT_FIELDS = {"aadhaar4": 4, "phone": 10}

# Number words as speech recognition writes them (native script), plus English digits said aloud.
DIGIT_WORDS = {
    "te": {
        "సున్నా": "0", "సున్న": "0", "జీరో": "0", "ఒకటి": "1", "ఒక్కటి": "1", "వన్": "1", "రెండు": "2", "టూ": "2",
        "మూడు": "3", "త్రీ": "3", "నాలుగు": "4", "ఫోర్": "4", "ఐదు": "5", "అయిదు": "5", "ఫైవ్": "5", "ఆరు": "6",
        "సిక్స్": "6", "ఏడు": "7", "సెవెన్": "7", "ఎనిమిది": "8", "ఎయిట్": "8", "తొమ్మిది": "9", "నైన్": "9",
    },
    "hi": {
        "शून्य": "0", "जीरो": "0", "ज़ीरो": "0", "एक": "1", "वन": "1", "दो": "2", "टू": "2", "तीन": "3", "थ्री": "3",
        "चार": "4", "फोर": "4", "पांच": "5", "पाँच": "5", "पाच": "5", "फाइव": "5", "छह": "6", "छः": "6", "छे": "6", "छ": "6",
        "सिक्स": "6", "सात": "7", "सेवन": "7", "आठ": "8", "एट": "8", "नौ": "9", "नाइन": "9",
    },
    # English: whole words only (see _english_digits); Whisper often writes digits directly ("98480 12345").
    "en": {
        "zero": "0", "oh": "0", "one": "1", "two": "2", "three": "3", "four": "4",
        "five": "5", "six": "6", "seven": "7", "eight": "8", "nine": "9",
    },
}
NATIVE_DIGITS = {**{chr(0x0C66 + i): str(i) for i in range(10)}, **{chr(0x0966 + i): str(i) for i in range(10)}}


def _english_digits(text: str) -> str:
    """'nine eight 4 7' / 'double five' / '98480-12345' -> digits. Other words are ignored."""
    words, out, repeat = DIGIT_WORDS["en"], [], 1
    for token in understand.normalize(text).split():
        if token in ("double", "triple"):
            repeat = 2 if token == "double" else 3
            continue
        digits = token if token.isdigit() else words.get(token, "")
        if digits:
            out.append(digits[0] * repeat + digits[1:])
        repeat = 1
    return "".join(out)


def spoken_digits(text: str, lang: str) -> str:
    """'తొమ్మిది ఎనిమిది 4 ఏడు' -> '9847'. Words may also run together ('రెండుమూడు')."""
    if lang == "en":
        return _english_digits(text)
    words = sorted(DIGIT_WORDS[lang].items(), key=lambda kv: -len(kv[0]))
    out = []
    for token in understand.normalize(text).split():
        token = "".join(NATIVE_DIGITS.get(c, c) for c in token)
        found, i = [], 0
        while i < len(token):
            if token[i].isdigit():
                found.append(token[i])
                i += 1
                continue
            for word, digit in words:
                if token.startswith(word, i):
                    found.append(digit)
                    i += len(word)
                    break
            else:
                found = []  # an ordinary word ("నంబర్", "दोबारा"): it is not a number, ignore all of it
                break
        out += found
    return "".join(out)


def _whole_words(text: str) -> str:
    """Drop broken pieces the recogniser sometimes leaves, like 'ూరు' (a vowel sign with its letter cut off)."""
    words = text.replace("।", " ").replace(".", " ").replace(",", " ").split()
    return " ".join(w for w in words if not unicodedata.category(w[0]).startswith("M"))


def _strip_phrases(text: str, field: str, lang: str) -> str:
    """Drop 'my name is' / 'my village is' and polite endings, keep the rest as she said it."""
    words = content.lines()["field_strip"]
    norm = _whole_words(text)
    for phrase in sorted(words.get(field, {}).get(lang, []) + words["any"][lang], key=len, reverse=True):
        if norm.lower().startswith(phrase + " "):  # English: "My name is ..." starts with a capital
            norm = norm[len(phrase) + 1:]
        if norm.lower().endswith(" " + phrase):
            norm = norm[: -len(phrase) - 1]
    return norm.strip()


def read_field(field: str, text: str, lang: str) -> dict:
    """Returns {"value": what goes in the box, "ok": whether it looks complete, "skip": she asked to skip}."""
    if understand.best_match(understand.normalize(text), content.lines()["skip_words"][lang], fuzzy=False) > 0:
        return {"value": "", "ok": False, "skip": True}
    if field in DIGIT_FIELDS:
        digits = spoken_digits(text, lang)
        if field == "aadhaar4":
            digits = digits[-4:]  # only the last 4 digits are ever kept, even if she says the whole number
        return {"value": digits, "ok": len(digits) == DIGIT_FIELDS[field], "skip": False}
    value = _strip_phrases(text, field, lang)
    return {"value": value, "ok": bool(value), "skip": False}


def spoken_value(field: str, value: str, lang: str) -> str:
    """How the value is read back: digits one by one, so '9847' is heard as 'nine eight four seven'."""
    if field in DIGIT_FIELDS:
        names = {}
        for word, digit in DIGIT_WORDS[lang].items():
            names.setdefault(digit, word)  # the first word listed for each digit is the plain native one
        return " ".join(names[d] for d in value)
    return value


def confirm_answer(text: str, lang: str) -> str | None:
    """'yes', 'no' or None for her answer to 'Is this right?'."""
    norm = understand.normalize(text)
    if not norm:
        return None
    heard_as = content.lines()["confirm_heard_as"][lang]  # short yes / no words the recogniser often mis-writes
    first = norm.split()[0]
    if first in heard_as:
        return heard_as[first]
    lead = understand._leading_answer(norm, lang)
    return lead or understand._generic_answer(norm, lang)


def prompts(lang: str) -> dict:
    """The spoken question for each field."""
    q = content.lines()["field_questions"]
    return {f: {"text": q[f][lang], "en": q[f]["en"]} for f in FIELDS}


def confirm_line(field: str, value: str, lang: str) -> dict:
    """'Your phone: nine eight ... Is this right?'"""
    t = content.lines()["field_confirm"]
    label = content.lines()["field_labels"][field]
    return {
        "text": t[lang].replace("{label}", label[lang]).replace("{value}", spoken_value(field, value, lang)),
        "en": t["en"].replace("{label}", label["en"]).replace("{value}", value),
    }


def fixed_lines(lang: str) -> list[str]:
    """Every fixed line of the letter helper, so it is turned into audio at build time."""
    l = content.lines()
    return [l["field_questions"][f][lang] for f in FIELDS] + [l[k][lang] for k in ("fill_intro", "fill_done", "fill_retry")]
