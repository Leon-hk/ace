import re


def correct_option(question):
    options = question["options"]
    expected = " ".join(question["correct_answer"].split()).casefold()
    for index, option in enumerate(options):
        if " ".join(option.split()).casefold() == expected:
            return index
    if re.fullmatch(r"[a-z][.)]?", expected):
        index = ord(expected[0]) - ord("a")
        if index < len(options):
            return index
    return None


def quiz_questions(unit):
    for question in unit["questions"]:
        index = correct_option(question) if question["options"] else None
        if index is not None or not question["options"]:
            yield question, index


def question_subtopic(unit, question):
    label = question.get("subtopic")
    return label.strip() if isinstance(label, str) and label.strip() else unit["topic_name"]


def unit_metadata(unit):
    by_subtopic = {
        label.strip(): [] for label in unit.get("subtopics", [])
        if isinstance(label, str) and label.strip()
    }
    for question, _ in quiz_questions(unit):
        by_subtopic.setdefault(question_subtopic(unit, question), []).append(question["id"])
    return {
        "unitId": unit["unit_id"],
        "title": unit["topic_name"],
        "slideRange": unit["slide_range"],
        "questionCount": sum(map(len, by_subtopic.values())),
        "subtopics": [
            {"title": title, "questionIds": ids}
            for title, ids in by_subtopic.items() if ids
        ],
    }
