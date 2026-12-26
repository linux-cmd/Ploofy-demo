# Vendored three.js

`three.bundle.min.js` is three.js r188 (MIT, see LICENSE-three.txt) plus ten addons, bundled into one ES module so the dashboard keeps working offline with no package installation.

To regenerate it, in a scratch folder outside this repository:

```sh
npm i three@0.188.0 esbuild
cat > entry.js <<'EOF'
export * from 'three'
export {EffectComposer} from 'three/addons/postprocessing/EffectComposer.js'
export {RenderPass} from 'three/addons/postprocessing/RenderPass.js'
export {UnrealBloomPass} from 'three/addons/postprocessing/UnrealBloomPass.js'
export {OutputPass} from 'three/addons/postprocessing/OutputPass.js'
export {RoundedBoxGeometry} from 'three/addons/geometries/RoundedBoxGeometry.js'
export {Font} from 'three/addons/loaders/FontLoader.js'
export {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js'
export {RoomEnvironment} from 'three/addons/environments/RoomEnvironment.js'
export {ShaderPass} from 'three/addons/postprocessing/ShaderPass.js'
export {BokehPass} from 'three/addons/postprocessing/BokehPass.js'
EOF
npx esbuild entry.js --bundle --format=esm --minify --legal-comments=none --outfile=three.bundle.min.js
```

Then copy the output here.

The fonts in assets/fonts are Space Grotesk 700 and Inter 600 from @fontsource (SIL OFL 1.1, licences beside them), converted to three.js typeface JSON with opentype.js and limited to Latin characters.
