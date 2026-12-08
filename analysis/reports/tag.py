"""Frozen term lists for the pre-registered tests (PREREG.md). Do not edit after results are read; add new lists
as new names and log them under Amendments."""
import re

SPECIES = {
    'trout': r'\btrout\b|\bspecks?\b|speckled',
    'redfish': r'\bred(fish|s)\b|\bbull reds?\b|slot reds?',
    'flounder': r'\bflounder\b|\bflatties\b',
    'drum': r'\b(black )?drum\b',
    'sheepshead': r'\bsheepshead\b',
}
TERMS = {
    'DEEP': r'\bdeep(er)?\b|\bchannels?\b|\bguts?\b|\bledges?\b|\bholes?\b|drop[- ]?offs?|\bdropoffs?\b|\bicw\b|intracoastal|\bship channel\b',
    'FLAT': r'\bflats?\b|\bshallow(s|er)?\b|\bskinny\b|\bshorelines?\b|\bwad(e|ing|ers?)\b|\bknee[- ]deep\b',
    'DRAIN': r'\bdrains?\b|\bbayous?\b|\bmarsh(es)?\b|\bback lakes?\b|\bback bays?\b|\bcreeks?\b|\bcuts?\b',
    'PROTECTED': r'\blee\b|\bprotected\b|\bsheltered\b|out of the wind|\bback lakes?\b|\bcalm(er)? (water|side|shore)',
    'WINDWARD': r'wind[- ]?blown|\bwindward\b|where the wind|wind is blowing (into|onto)|downwind shore|windy shorelines?',
    'PASS': r'\bpass(es)?\b|\bjett(y|ies)\b|\bchannels?\b|\bcuts?\b|\bgulf\b',
    'JETTY': r'\bjett(y|ies)\b|\bpilings?\b|\brocks?\b|\briprap\b|\bpiers?\b|\bbulkheads?\b|\bdocks?\b',
    'SURF': r'\bjett(y|ies)\b|\bpass(es)?\b|\bsurf\b|\bbeach(es)?\b|\bgulf\b',
    'SHELL': r'\breefs?\b|\bshell\b|\boysters?\b|\bmud and shell\b',
}
DEPTH = re.compile(r'(\d{1,2}(?:\.\d)?)\s*(?:-|to|–)\s*(\d{1,2}(?:\.\d)?)\s*(?:ft|feet|foot)\b|(\d{1,2}(?:\.\d)?)\s*(?:ft|feet|foot)\b', re.I)
TEMP = re.compile(r'(\d{2})\s*degrees', re.I)

def sentences(text):
    return [s.strip() for s in re.split(r'(?<=[.!?;])\s+', text) if s.strip()]

def has(pattern, text):
    return re.search(pattern, text, re.I) is not None

def depths(text):
    out = []
    for m in DEPTH.finditer(text):
        if m.group(1):
            a, b = float(m.group(1)), float(m.group(2))
            if 0 < a <= b <= 30: out.append((a + b) / 2)
        else:
            a = float(m.group(3))
            if 0 < a <= 30: out.append(a)
    return out
