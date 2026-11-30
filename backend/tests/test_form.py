"""Letter details by voice: spoken numbers, names, skip / confirm answers, and the extra letter sentence."""
import pytest

from app import content, documents, form
from test_flows import _finished  # pytest puts this folder on the import path


@pytest.mark.parametrize("lang,text,expected", [
    ("te", "తొమ్మిది ఎనిమిది నాలుగు ఏడు", "9847"),
    ("te", "సున్నా ఒకటి రెండు మూడు", "0123"),
    ("te", "రెండుమూడు ఐదు ఆరు", "2356"),            # words run together
    ("te", "నా నంబర్ 98 నాలుగు 7", "9847"),          # digits and words mixed; ordinary words ignored
    ("te", "౯౮౪౭", "9847"),                           # Telugu digits
    ("hi", "नौ आठ चार सात", "9847"),
    ("hi", "शून्य एक दो तीन", "0123"),
    ("hi", "पांच छह सात आठ", "5678"),
    ("hi", "दोबारा बोलूँ? चार चार", "44"),            # "दोबारा" is a word, not "दो"
    ("hi", "९८४७", "9847"),                           # Devanagari digits
    ("hi", "नौ आठ सात छः पाच चार", "987654"),         # real mis-writings from our voice test
])
def test_spoken_digits(lang, text, expected):
    assert form.spoken_digits(text, lang) == expected


def test_aadhaar_keeps_only_last_four():
    out = form.read_field("aadhaar4", "ఒకటి రెండు మూడు నాలుగు ఐదు ఆరు ఏడు ఎనిమిది తొమ్మిది సున్నా ఒకటి రెండు", "te")
    assert out == {"value": "9012", "ok": True, "skip": False}


@pytest.mark.parametrize("text,ok", [("9 8 4 7 1 2 3 4 5 6", True), ("నైన్ ఎయిట్ ఫోర్", False)])
def test_phone_needs_ten_digits(text, ok):
    assert form.read_field("phone", text, "te")["ok"] is ok


@pytest.mark.parametrize("lang,field,text,expected", [
    ("te", "name", "నా పేరు లక్ష్మి అండి", "లక్ష్మి"),
    ("te", "village", "మా ఊరు పెద్దాపురం", "పెద్దాపురం"),
    ("hi", "name", "मेरा नाम सुनीता देवी है", "सुनीता देवी"),
    ("hi", "village", "मेरा गांव रामपुर", "रामपुर"),
    ("te", "village", "ూరు పెద్దపురం", "పెద్దపురం"),          # real: first letter cut off by the recogniser
])
def test_name_and_village_drop_filler_words(lang, field, text, expected):
    assert form.read_field(field, text, lang)["value"] == expected


@pytest.mark.parametrize("lang,text", [("te", "వద్దు"), ("hi", "छोड़ो"), ("hi", "रहने दो")])
def test_skip(lang, text):
    assert form.read_field("phone", text, lang)["skip"] is True


@pytest.mark.parametrize("lang,text,expected", [
    ("te", "అవును", "yes"), ("te", "లేదు తప్పు", "no"), ("hi", "हाँ सही है", "yes"), ("hi", "नहीं", "no"), ("te", "", None),
    ("hi", "हर", "yes"), ("te", "ఏదు", "no"),
])
def test_confirm_answer(lang, text, expected):
    assert form.confirm_answer(text, lang) == expected


def test_digits_are_read_back_one_by_one():
    line = form.confirm_line("aadhaar4", "9847", "te")
    assert "తొమ్మిది ఎనిమిది నాలుగు ఏడు" in line["text"] and "9847" in line["en"]


@pytest.mark.parametrize("lang", ["te", "hi"])
def test_letter_gets_details_from_facts_without_placeholders(lang):
    convo = _finished(lang)
    details = convo.result["letter"]["details"]
    expected = content.rules()["letter_details"]["pension_type"]["widow"]
    assert expected[lang] in details["text"] and expected["en"] in details["en"]
    assert "{" not in details["text"] and "{" not in details["en"]


def test_unknown_facts_are_left_out_of_letter():
    assert documents.letter_details({"pension_type": "unknown"}, "te") == {"text": "", "en": ""}


def test_form_questions_exist_for_every_field():
    for lang in ("te", "hi"):
        questions = form.prompts(lang)
        assert set(questions) == set(form.FIELDS) and all(q["text"] and q["en"] for q in questions.values())


def test_form_endpoints():
    """The letter page's two calls: the spoken questions, and one heard answer (silence -> nothing filled)."""
    import base64
    pytest.importorskip("httpx")  # FastAPI's test client needs it: pip install pytest httpx
    from fastapi.testclient import TestClient
    from app import main, speech_to_text

    speech_to_text._models.setdefault("te", type("Silent", (), {"recognize": lambda *a, **k: ""})())
    client = TestClient(main.app)  # no `with`: models are not loaded, so this stays fast
    lines = client.get("/api/form/te").json()
    assert set(lines["questions"]) == set(form.FIELDS) and lines["fill_intro"]["audio"].startswith("/audio/")
    pcm = base64.b64encode(b"\x00\x00" * 16000).decode()
    heard = client.post("/api/form/hear", json={"lang": "te", "field": "phone", "pcm": pcm}).json()
    assert heard["value"] == "" and heard["confirm"] is None
    assert client.post("/api/form/hear", json={"lang": "xx", "field": "phone", "pcm": pcm}).status_code == 400


def test_every_fixed_form_line_is_pregenerated():
    for lang in ("te", "hi"):
        lines = documents.all_spoken_lines(lang)
        assert all(text in lines for text in form.fixed_lines(lang))
