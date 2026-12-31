#!/bin/sh
# Assemble l'écran de l'appli : page web + natif.js. Usage : page.sh page.html sortie.html
python3 - "$1" "$2" "$(dirname "$0")/../ecran" <<'P'
import sys
s=open(sys.argv[1],encoding='utf-8').read(); v="LOOKAHEAD=IS_ANDROID?0.4:0.12"
s=s.replace(v,"LOOKAHEAD=0.2"); import re
assert v not in s or "LOOKAHEAD=0.2" in s
s=re.sub(r'const APP_VERSION="[^"]*"','const APP_VERSION="Appli · version 53"',s); 
if "installeBoucle=function" not in s: s=s.replace("</body>",'<script>\n'+open(sys.argv[3]+'/boucle.js',encoding='utf-8').read()+'</script>\n</body>')
if "Une couleur par mode" not in s: s=s.replace("</body>",'<style>\n'+open(sys.argv[3]+'/couleurs.css',encoding='utf-8').read()+'</style>\n</body>')
i=s.rindex("</body>")
open(sys.argv[2],"w",encoding='utf-8').write(s[:i]+'<script src="sons/sons.js"></script>\n<script src="natif.js"></script>\n<script src="moog.js"></script>\n'+s[i:])
P
