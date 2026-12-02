import os, math

OUT = os.path.join(os.path.dirname(__file__), "static", "images")
os.makedirs(OUT, exist_ok=True)

STAR = "".join(
    f'<circle cx="{(i*97)%400}" cy="{(i*53)%250}" r="{1.8 if i%5==0 else 1}" '
    f'opacity="{0.25+((i*13)%60)/100:.2f}"/>' for i in range(46))
GRID = "".join(
    f'<line x1="{i*32}" y1="0" x2="{i*32}" y2="250"/>'
    f'<line x1="0" y1="{i*32}" x2="400" y2="{i*32}"/>' for i in range(13))

GL = ('<filter id="gl"><feGaussianBlur stdDeviation="4" result="b"/>'
      '<feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter>')

def bricks():
    cols = ["#EC4899","#F472B6","#FBBF24","#FCD34D","#00D9FF","#38BDF8","#8B5CF6","#A78BFA"]
    out = []
    for r in range(4):
        for c in range(7):
            out.append(f'<rect x="{24+c*51}" y="{34+r*24}" width="45" height="18" rx="5" '
                       f'fill="{cols[(r*7+c)%len(cols)]}" opacity="{1-r*0.16:.2f}"/>')
    return "".join(out)

FILES = {}

FILES["snake.svg"] = f'''<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 250">
<defs><linearGradient id="bg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#0B1224"/><stop offset="1" stop-color="#160F2E"/></linearGradient>
<linearGradient id="sn" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#00D9FF"/><stop offset="1" stop-color="#8B5CF6"/></linearGradient>{GL}</defs>
<rect width="400" height="250" fill="url(#bg)"/>
<g stroke="rgba(255,255,255,.06)" stroke-width="1">{GRID}</g>
<g filter="url(#gl)">
<rect x="60" y="70" width="34" height="34" rx="9" fill="url(#sn)"/>
<rect x="100" y="70" width="34" height="34" rx="9" fill="url(#sn)" opacity=".92"/>
<rect x="140" y="70" width="34" height="34" rx="9" fill="url(#sn)" opacity=".84"/>
<rect x="140" y="110" width="34" height="34" rx="9" fill="url(#sn)" opacity=".76"/>
<rect x="140" y="150" width="34" height="34" rx="9" fill="url(#sn)" opacity=".68"/>
<rect x="180" y="150" width="34" height="34" rx="9" fill="url(#sn)" opacity=".6"/>
<rect x="220" y="150" width="34" height="34" rx="9" fill="url(#sn)" opacity=".52"/>
<circle cx="300" cy="70" r="17" fill="#EC4899"/>
<circle cx="300" cy="70" r="26" fill="none" stroke="#EC4899" stroke-width="2" opacity=".55"/>
<circle cx="72" cy="82" r="4" fill="#04121a"/><circle cx="88" cy="82" r="4" fill="#04121a"/>
</g>
<text x="24" y="232" font-family="Orbitron,sans-serif" font-size="17" font-weight="700" fill="#00D9FF" opacity=".9" letter-spacing="3">NEON SNAKE</text>
</svg>'''

FILES["tictactoe.svg"] = f'''<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 250">
<defs><linearGradient id="bg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#0B1224"/><stop offset="1" stop-color="#101B33"/></linearGradient>{GL}</defs>
<rect width="400" height="250" fill="url(#bg)"/>
<g filter="url(#gl)" stroke="#8B5CF6" stroke-width="7" stroke-linecap="round">
<line x1="155" y1="45" x2="155" y2="205"/><line x1="245" y1="45" x2="245" y2="205"/>
<line x1="110" y1="100" x2="290" y2="100"/><line x1="110" y1="155" x2="290" y2="155"/></g>
<g filter="url(#gl)" fill="none" stroke-width="9" stroke-linecap="round">
<g stroke="#00D9FF"><path d="M62 58 L98 92"/><path d="M98 58 L62 92"/></g>
<g stroke="#EC4899"><circle cx="199" cy="75" r="17"/></g>
<g stroke="#00D9FF"><path d="M262 118 L298 152"/><path d="M298 118 L262 152"/></g>
<g stroke="#EC4899"><circle cx="112" cy="180" r="17"/></g>
<g stroke="#00D9FF"><path d="M182 173 L218 207"/><path d="M218 173 L182 207"/></g></g>
<text x="24" y="232" font-family="Orbitron,sans-serif" font-size="17" font-weight="700" fill="#8B5CF6" letter-spacing="3">TIC TAC TOE</text>
</svg>'''

FILES["memory.svg"] = f'''<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 250">
<defs><linearGradient id="bg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#0B1224"/><stop offset="1" stop-color="#1A0F2B"/></linearGradient>
<linearGradient id="c1" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#8B5CF6"/><stop offset="1" stop-color="#EC4899"/></linearGradient>{GL}</defs>
<rect width="400" height="250" fill="url(#bg)"/>
<g filter="url(#gl)">
<rect x="52" y="52" width="72" height="94" rx="12" fill="url(#c1)" transform="rotate(-8 88 99)"/>
<rect x="140" y="46" width="72" height="94" rx="12" fill="#101729" stroke="#00D9FF" stroke-width="3" transform="rotate(3 176 93)"/>
<rect x="232" y="52" width="72" height="94" rx="12" fill="url(#c1)" transform="rotate(9 268 99)"/>
<rect x="94" y="140" width="72" height="80" rx="12" fill="#101729" stroke="#EC4899" stroke-width="3" transform="rotate(5 130 180)"/>
<rect x="204" y="142" width="72" height="80" rx="12" fill="url(#c1)" transform="rotate(-6 240 182)"/></g>
<g fill="#fff" font-family="Orbitron,sans-serif" font-size="34" font-weight="700" text-anchor="middle">
<text x="88" y="112" transform="rotate(-8 88 99)">&#9733;</text>
<text x="268" y="112" transform="rotate(9 268 99)">&#9733;</text>
<text x="240" y="196" transform="rotate(-6 240 182)">&#9733;</text></g>
<text x="176" y="105" font-family="Orbitron,sans-serif" font-size="30" font-weight="700" fill="#00D9FF" text-anchor="middle">?</text>
<text x="130" y="192" font-family="Orbitron,sans-serif" font-size="30" font-weight="700" fill="#EC4899" text-anchor="middle">?</text>
<text x="24" y="240" font-family="Orbitron,sans-serif" font-size="17" font-weight="700" fill="#EC4899" letter-spacing="3">MEMORY MATCH</text>
</svg>'''

FILES["shooter.svg"] = f'''<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 250">
<defs><linearGradient id="bg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#05070F"/><stop offset="1" stop-color="#111A33"/></linearGradient>
<linearGradient id="ship" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#00D9FF"/><stop offset="1" stop-color="#8B5CF6"/></linearGradient>{GL}</defs>
<rect width="400" height="250" fill="url(#bg)"/>
<g fill="#fff">{STAR}</g>
<g filter="url(#gl)">
<path d="M200 168 L166 214 L200 202 L234 214 Z" fill="url(#ship)"/>
<rect x="192" y="150" width="16" height="30" rx="5" fill="#00D9FF"/>
<g fill="#EC4899"><path d="M110 52 L146 52 L136 76 L120 76 Z"/>
<path d="M254 40 L290 40 L280 64 L264 64 Z"/><path d="M182 30 L218 30 L208 54 L192 54 Z"/></g>
<g fill="none" stroke="#EC4899" stroke-width="3" opacity=".7">
<path d="M110 52 L146 52 L136 76 L120 76 Z"/><path d="M254 40 L290 40 L280 64 L264 64 Z"/></g>
<rect x="196" y="110" width="8" height="30" rx="4" fill="#FBBF24"/>
<rect x="196" y="86" width="8" height="24" rx="4" fill="#FBBF24" opacity=".7"/></g>
<text x="24" y="240" font-family="Orbitron,sans-serif" font-size="17" font-weight="700" fill="#00D9FF" letter-spacing="3">SPACE SHOOTER</text>
</svg>'''

FILES["rps.svg"] = f'''<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 250">
<defs><linearGradient id="bg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#0B1224"/><stop offset="1" stop-color="#241033"/></linearGradient>{GL}</defs>
<rect width="400" height="250" fill="url(#bg)"/>
<g filter="url(#gl)" font-size="86" text-anchor="middle" font-family="Segoe UI Emoji,Apple Color Emoji,sans-serif">
<text x="90" y="140">&#x270A;</text><text x="200" y="140">&#x270C;&#xFE0F;</text><text x="310" y="140">&#x270B;</text></g>
<g fill="none" stroke-width="3" opacity=".55">
<circle cx="90" cy="112" r="56" stroke="#00D9FF"/><circle cx="200" cy="112" r="56" stroke="#8B5CF6"/>
<circle cx="310" cy="112" r="56" stroke="#EC4899"/></g>
<text x="200" y="212" font-family="Orbitron,sans-serif" font-size="26" font-weight="900" fill="#fff" text-anchor="middle">VS</text>
<text x="24" y="240" font-family="Orbitron,sans-serif" font-size="15" font-weight="700" fill="#EC4899" letter-spacing="2">ROCK PAPER SCISSORS</text>
</svg>'''

FILES["brickbreaker.svg"] = f'''<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 250">
<defs><linearGradient id="bg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#0B1224"/><stop offset="1" stop-color="#150E2A"/></linearGradient>{GL}</defs>
<rect width="400" height="250" fill="url(#bg)"/>
<g filter="url(#gl)">{bricks()}
<circle cx="238" cy="176" r="12" fill="#fff"/><circle cx="238" cy="176" r="20" fill="none" stroke="#fff" stroke-width="2" opacity=".35"/>
<rect x="196" y="214" width="90" height="14" rx="7" fill="#00D9FF" opacity=".35"/>
<rect x="196" y="214" width="90" height="14" rx="7" fill="none" stroke="#00D9FF" stroke-width="3"/></g>
<text x="24" y="242" font-family="Orbitron,sans-serif" font-size="15" font-weight="700" fill="#FBBF24" letter-spacing="2">BRICK BREAKER</text>
</svg>'''

for name, content in FILES.items():
    with open(os.path.join(OUT, name), "w", encoding="utf-8") as f:
        f.write(content)
    print("wrote", name)
