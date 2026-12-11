"""Build on-demand lookup tables from the original Princeton WordNet archive."""
import collections
import json
from pathlib import Path
import re
import sys
from zipfile import ZipFile

archive, destination = map(Path, sys.argv[1:])
destination.mkdir(parents=True, exist_ok=True)
tables = collections.defaultdict(dict)

def entry(word):
    prefix = word[:2] if re.fullmatch("[a-z]{2}", word[:2]) else "other"
    return tables[prefix].setdefault(word, {})

with ZipFile(archive) as source:
    members = {Path(item.filename).name: item for item in source.infolist() if not item.is_dir()}

    def read(name):
        return source.read(members[name]).decode("utf-8").splitlines()

    for pos in ("noun", "verb", "adj", "adv"):
        senses = {}
        for line in read(f"data.{pos}"):
            if not line[:1].isdigit():
                continue
            fields, gloss = line.split("|", 1)
            tokens = fields.split()
            count = int(tokens[3], 16)
            synonyms = tokens[4:4 + count * 2:2]
            senses[tokens[0]] = [gloss.strip(), synonyms]

        for line in read(f"index.{pos}"):
            if line.startswith(" "):
                continue
            fields = line.split()
            if fields:
                entry(fields[0])[pos] = [senses[offset] for offset in fields[-int(fields[2]):]]

        if f"{pos}.exc" in members:
            for line in read(f"{pos}.exc"):
                word, *roots = line.split()
                exceptions = entry(word).setdefault("exceptions", {})
                exceptions.setdefault(pos, []).extend(roots)

    license_text = source.read(members["LICENSE"])
    (destination / "wordnet-license.txt").write_bytes(license_text)
    for prefix, entries in tables.items():
        (destination / f"wn-{prefix}.json").write_text(
            json.dumps(entries, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    print(f"WordNet: {sum(map(len, tables.values())):,} lookup keys across {len(tables)} files")
