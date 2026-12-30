/* Takes the iPhone's share extension out of the app's build, for when it does not compile
   or sign: the app then builds as before it. `git checkout ios` puts it back. */
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
const ios = process.argv[2] ?? fileURLToPath(new URL('../ios/App/', import.meta.url));
function without(file, parts) {
  const path = `${ios}/${file}`; let text = readFileSync(path, 'utf8');
  for (const part of parts) text = text.replace(part, '');
  writeFileSync(path, text);
}
without('App.xcodeproj/project.pbxproj', [/^\s*\w+ \/\* Embed Foundation Extensions \*\/,\n/m, /^\s*\w+ \/\* PBXTargetDependency \*\/,\n/m,
  /* and the app's own two files for it, which have not been compiled either */
  /^\s*\w+ \/\* SharedInPlugin\.swift in Sources \*\/,\n/m, /^\s*\w+ \/\* SharedStore\.swift in Sources \*\/,\n/m]);
without('App/WakaViewController.swift', [/^.*SharedInPlugin\(\).*\n/m]);
without('App/App.entitlements', [/^\s*<key>com\.apple\.security\.application-groups<\/key>\n.*\n/m]);
without('App/Info.plist', [/^\s*<key>WakaShareGroup<\/key>\n.*\n/m]);
console.log('The app is built without the share extension now. To put it back: git checkout ios');
