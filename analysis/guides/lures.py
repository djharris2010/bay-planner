"""Lure / bait lexicon shared by extract.py (TSFMag, runner) and tpwd_lures.py (TPWD archive, local)."""
import re
SPECIES = {'trout': r'\b(trout|specks?|speckled|sows?)\b', 'reds': r'\b(reds|redfish|red drum|bull reds?|slot reds?)\b',
           'flounder': r'\b(flounder|flatfish|flatties)\b', 'drum': r'\bblack drum|\bdrum\b', 'sheepshead': r'\bsheepshead\b'}
TYPES = {
 'soft plastic': r'\b(soft[- ]plastics?|plastics?|paddle[- ]?tails?|swimbaits?|shad tails?|jerk ?shads?|curly tails?|tails on|bass assassins?|saltwater assassins?|down south|norton|sand eels?|kelley wiggler|egret|chicken boy|mansfield mauler|little fishies|hackberry|deadly dudley|wacky fluke|bomber.?saltwater.?grade|flats minnow)\b',
 'scented plastic (Gulp)': r'\bgulps?\b',
 'shrimp imitation': r'\b(vudu|doa shrimp|shrimp imitations?|artificial shrimp|egret vudu|zman shrimp|z-?man|savage shrimp)\b',
 'topwater': r'\b(top ?waters?|she dogs?|super spooks?|spooks?|skitter ?walks?|ghost|walk[- ]the[- ]dog|chug|pop(per)?s?\b(?! ?cork)|plugs?)\b',
 'suspending twitchbait': r'\b(corkys?|corky fat ?boys?|fat ?boys?|devils? eyes?|paul brown|mirrolures?|mirrodines?|catch 2000|catch 5|51m|52m|twitch ?baits?|slow[- ]sink\w*|suspending|jerkbaits?|soft-dine|maniac mullet)\b',
 'popping cork': r'\b(popping corks?|corks?|mansfield maulers?|rattle corks?|cajun thunder)\b',
 'spoon': r'\b(spoons?|gold spoons?|weedless spoons?)\b',
 'jig/bucktail': r'\b(bucktails?|flounder jigs?|jigs? tipped|jigheads?|jig heads?|jigs?)\b',
 'live shrimp': r'\blive shrimp\b', 'dead/fresh shrimp': r'\b(dead|fresh dead|frozen|peeled) shrimp\b',
 'live finfish (croaker/perch/mullet/minnow)': r'\b(live (bait|croakers?|mullet|piggy|perch|shad|pinfish)|croakers?|piggy perch|mud ?minnows?|finger mullet|live mullet)\b',
 'cut bait/crab': r'\b(cut (bait|mullet|shad|menhaden)|crabs?|fiddler)\b',
}
COLORS = ['chartreuse', 'white', 'pink', 'glow', 'pearl', 'plum', 'purple', 'red shad', 'morning glory', 'strawberry', 'watermelon', 'bone',
          'black', 'root ?beer', 'red/white', 'gold', 'silver', 'electric chicken', 'new penny', 'salt (and|&|n) pepper', 'limetreuse',
          'copper', 'opening night', 'pumpkin ?seed', 'texas roach', 'smoke', 'black magic', 'midnight', 'molten', 'mansfield margarita',
          'slam(o|-)?licious', 'camo', 'clear', 'red ?head', 'blue', 'green', 'orange', 'red', 'dark', 'bright', 'natural']
CLARITY = {'clear': r'\b(clear|clean|green) water|\bwater (is|was) (clear|clean)', 'muddy': r'\b(muddy|off[- ]colou?red|dirty|stained|murky|sandy) water|\bwater (is|was) (muddy|dirty|off[- ]colou?red)'}
WEIGHT = re.compile(r'\b(1/16|1/8|3/16|1/4|3/8|1/2)[- ]?(oz|ounce)', re.I)
C = lambda d: {k: re.compile(v, re.I) for k, v in d.items()}
SPECIES, TYPES, CLARITY = C(SPECIES), C(TYPES), C(CLARITY)
COLRE = {c.replace(' ?', ' ').replace('(o|-)?', 'o').replace('(and|&|n)', 'and'): re.compile(r'\b' + c + r'\b', re.I) for c in COLORS}
def sentences(t): return [x for x in re.split(r'(?<=[.!?])\s+', t) if len(x) > 15]
def lure_hits(text):
    """Yield (species, type, colors, weights) per species x lure type in the same sentence."""
    out = []
    for se in sentences(text):
        sp = [k for k, r in SPECIES.items() if r.search(se)]
        if not sp: continue
        ty = [k for k, r in TYPES.items() if r.search(se)]
        if not ty: continue
        sc = re.sub(r'\b(black drum|red drum|redfish|bull reds?|reds|black magic drum|gold spoons?|silver (trout|perch)|sand trout|white trout|white shrimp|brown shrimp|clear(ing)? water|clear water|green water|blue crabs?|mud minnows?)\b', ' ', se, flags=re.I)
        cols = [k for k, r in COLRE.items() if r.search(sc)]
        cols = [c for c in cols if not (c == 'red' and re.search(r'\bred(s|fish| drum)\b', se, re.I) and not re.search(r'\bred (and|&|/) ?white|red shad|red ?head', se, re.I))]
        ws = [w[0] for w in WEIGHT.findall(se)]
        for s in sp:
            for t in ty: out.append((s, t, cols, ws))
    return out
def clarity(text):
    c = [k for k, r in CLARITY.items() if r.search(text)]
    return c[0] if len(c) == 1 else ('mixed' if c else 'unstated')
