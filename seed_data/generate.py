"""Run from the repository root with python seed_data/generate.py."""
import csv
import sys
from itertools import product
from pathlib import Path

ROOT = Path(__file__).resolve().parent
sys.path.insert(0, str(ROOT.parent / "backend"))
from app.catalog import CHANNELS, PROJECT

FIRST = ("Aditi Ishaan Kavya Nikhil Neha Amit Megha Vikram Riya Dev Anjali Vivek "
         "Sanjana Ravi Nandini Karan Pallavi Aditya Tanvi Rahul").split()
LAST = ("Deka Bora Saikia Das Sharma Mehta Baruah Hazarika Roy Singh Jain Bhatia "
        "Ghosh Sen Nair Joshi Khanna Mukherjee Kapoor Gupta Nath Dutta Gogoi Verma").split()
OPTIONS = [
    ("3 BHK", "INR 1.45 crore", "Windsor, east-facing balcony"),
    ("4 BHK", "INR 2.30 crore", "Sovereign with two parking spaces"),
    ("Penthouse", "INR 4.10 crore", "Regent, private terrace preferred"),
]
HEADER = "name phone email project_id campaign source sub_source budget configuration timeline notes"


def row(name, number, i):
    config, budget, note = OPTIONS[i % 3]
    return [name, f"+9190000{number:05}", name.lower().replace(" ", ".")+"@example.com",
            PROJECT, *CHANNELS[i % 5], budget, config, "Within 6 months", note]


def write(filename, buyers, repeats):
    with (ROOT / filename).open("w", encoding="utf8", newline="") as file:
        writer = csv.writer(file, lineterminator="\n")
        writer.writerow(HEADER.split())
        writer.writerows(buyers)
        for i, buyer in enumerate(buyers[:repeats]):
            writer.writerow([*buyer[:4], *CHANNELS[(i+1) % 5], *buyer[7:-1], "Requested floor plan"])


if __name__ == "__main__":
    write("leads.csv", [row(f"{a} {b}", 1000+i, i)
                        for i, (a, b) in enumerate(product(FIRST, LAST))], 20)
    write("pipeline.csv", [row("Rhea Kashyap", 7001, 1), row("Arnav Boro", 7002, 0)], 0)
    write("demo.csv", [row(name, 2000+i, i) for i, name in enumerate(
        ["Mira Kalita", "Kabir Sinha", "Sneha Barman", "Dhruv Shah"])], 1)
    write("rehearsal.csv", [row(name, 3000+i, i) for i, name in enumerate(
        ["Ira Kapoor", "Sahil Baruah", "Ritika Roy", "Arnav Deka"])], 1)
    # Optional Pulse walkthrough inputs are enquiry rows only. Staff record
    # interactions, objections, visits and outcomes during the actual demo.
    write("pulse_scenarios.csv", [row(name, 9400+i, i) for i, name in enumerate(
        ["Arjun Mehta", "Ananya Baruah", "Rohan Das", "Tara Dutta", "Nikhil Barman"])], 0)
