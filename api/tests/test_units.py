"""Unit-aware number comparison (README failure #6)."""
import pytest
from app.pipeline.numbers import extract_numbers, number_check


@pytest.mark.parametrize(
    "claim,evidence,expected",
    [
        ("Light travels at about 299,792 kilometres per second.", "In vacuum, exactly 299,792,458 m/s.", "match"),
        ("Light travels at 300,000 km/s.", "The speed of light is 299,792,458 m/s.", "match"),
        ("Light travels at 150,000 km/s.", "The speed of light is 299,792,458 m/s.", "mismatch"),
        ("Everest is 8,849 metres tall.", "Its height is 8.849 km above sea level.", "match"),
        ("Everest is 8,849 metres tall.", "It rises 29,032 ft above sea level.", "match"),
        ("Everest is 9,500 metres tall.", "It rises 29,032 ft above sea level.", "mismatch"),
        ("Water boils at 100 degrees Celsius.", "Water boils at 212 \u00b0F at sea level.", "match"),
        ("Water boils at 90 degrees Celsius.", "At sea level, water boils at 100\u00b0C.", "mismatch"),
        ("A blue whale weighs up to 150 tonnes.", "Blue whales can weigh 150,000 kg.", "match"),
        ("The car tops out at 200 km/h.", "Its top speed is 124 mph.", "match"),
    ],
)
def test_units_convert_before_comparing(claim, evidence, expected):
    assert number_check(claim, evidence) == expected


def test_different_dimensions_never_compare():
    # a length is not evidence about a speed
    assert number_check("It travels at 300 km/s.", "The track is 300 km long.") == "absent"


def test_dollar_m_is_million_not_metres():
    (n,) = extract_numbers("$5m")
    assert n.value == 5e6 and n.dim == ""


def test_plain_numbers_unchanged():
    assert number_check("India's GDP grew 8.2% in FY24", "GDP grew 8.2 per cent in 2023-24") == "match"
    assert number_check("Mars has 2 moons", "Mars has two small moons, Phobos and Deimos, 2 in total") == "match"
