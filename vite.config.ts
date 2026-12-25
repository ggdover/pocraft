import {defineConfig} from 'vite'

// A classic script can load from file:// in both webviews without disabling CORS.
export default defineConfig({
  build:{modulePreload:false, cssCodeSplit:false,rollupOptions:{output:{format:'iife',inlineDynamicImports:true}}},
  plugins: [{name:'local-shell',transformIndexHtml:{order:'post',handler:html=>html.replace('type="module" crossorigin','defer').replace('rel="stylesheet" crossorigin','rel="stylesheet"')}}]
})
