// Build a signed Share Sheet workflow for one KittyKit HTTPS origin.
// Signing is explicit. Apple's "anyone" mode receives the workflow for validation.
import { execFileSync } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { mkdir, mkdtemp, readFile, rename, rm } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { tmpdir } from 'node:os'

if (process.platform !== 'darwin') throw Error('Signing a Shortcut requires macOS.')
const address = process.argv[2]
if (!address) throw Error('Usage: node scripts/shortcut.mjs https://your-site.example')
const { origin, protocol, hostname, port } = new URL(address)
if (protocol !== 'https:' || port || ![origin, origin + '/'].includes(address)) {
  throw Error('Use only the HTTPS origin where KittyKit is deployed at the root.')
}
// The device looks up only the file for its own host, even on a copied build.
const destination = join('output', 'shortcuts', hostname, 'Send-to-KittyKit.shortcut')
// A dedicated entry point also reaches the current parser in tabs with an
// older cached home page. The fragment isn't sent to the hosting service.
const prefix = origin + '/send#share64='
const text = randomUUID().toUpperCase()

const links = randomUUID().toUpperCase()
const encode = randomUUID().toUpperCase()
const url = randomUUID().toUpperCase()
const token = Value => ({ WFSerializationType: 'WFTextTokenAttachment', Value })
const output = (OutputUUID, OutputName) => ({ Type: 'ActionOutput', OutputUUID, OutputName })
// Text fields in Shortcuts use a placeholder and a UTF-16 range for each
// variable. Open URLs accepts a standalone input attachment.
const textField = (prefix, variable) => ({
  WFSerializationType: 'WFTextTokenString',
  Value: {
    string: prefix + '\uFFFC',
    attachmentsByRange: { ['{' + prefix.length + ', 1}']: variable },
  },
})
const workflow = {
  WFWorkflowName: 'Send to KittyKit',
  WFWorkflowTypes: ['ActionExtension'],
  WFWorkflowInputContentItemClasses: ['WFURLContentItem', 'WFStringContentItem', 'WFRichTextContentItem', 'WFSafariWebPageContentItem'],
  WFWorkflowHasShortcutInputVariables: true,
  WFWorkflowOutputContentItemClasses: [],
  WFWorkflowImportQuestions: [],
  WFQuickActionSurfaces: [],
  WFWorkflowMinimumClientVersion: 900,
  WFWorkflowMinimumClientVersionString: '900',
  WFWorkflowClientVersion: '4018.0.4',
  WFWorkflowIcon: { WFWorkflowIconStartColor: 4282601983, WFWorkflowIconGlyphNumber: 61440 },
  WFWorkflowActions: [
    {
      WFWorkflowActionIdentifier: 'is.workflow.actions.detect.link',
      WFWorkflowActionParameters: {
        UUID: links, WFInput: token({ Type: 'ExtensionInput' }),
      },
    },
    {
      // Keep the unmodified input first. Rich text and Safari can expose
      // a typed URL even if the visible text contains only a title.
      WFWorkflowActionIdentifier: 'is.workflow.actions.gettext',
      WFWorkflowActionParameters: {
        UUID: text, WFTextActionText: {
          WFSerializationType: 'WFTextTokenString',
          Value: {
            string: '\uFFFC\n\n\uFFFC',
            attachmentsByRange: {
              '{0, 1}': { Type: 'ExtensionInput' },
              '{3, 1}': output(links, 'URLs'),
            },
          },
        },
      },
    },
    {
      WFWorkflowActionIdentifier: 'is.workflow.actions.base64encode',
      WFWorkflowActionParameters: {
        UUID: encode, WFEncodeMode: 'Encode', WFBase64LineBreakMode: 'None',
        WFInput: token(output(text, 'Text')),
      },
    },
    {
      WFWorkflowActionIdentifier: 'is.workflow.actions.url',
      WFWorkflowActionParameters: {
        UUID: url,
        WFURLActionURL: textField(prefix, output(encode, 'Base64 Encoded')),
      },
    },
    {
      WFWorkflowActionIdentifier: 'is.workflow.actions.openurl',
      WFWorkflowActionParameters: { WFInput: token(output(url, 'URL')) },
    },
  ],
}

const folder = dirname(destination)
await mkdir(folder, { recursive: true, mode: 0o700 })
const temp = await mkdtemp(join(tmpdir(), 'sign-'))
const input = join(temp, 'KittyKit.shortcut')
const signed = join(temp, 'Send to KittyKit.shortcut')
try {
  execFileSync('/usr/bin/plutil', ['-convert', 'xml1', '-o', input, '-'], { input: JSON.stringify(workflow) })
  console.log('Signing the Share Sheet Shortcut for ' + origin + ' with Apple.')
  execFileSync('/usr/bin/shortcuts', ['sign', '--mode', 'anyone', '--input', input, '--output', signed],
    { stdio: 'inherit', timeout: 90000 })
  const file = await readFile(signed)
  if (!file.length || file.equals(await readFile(input))) throw Error('No signed file was produced.')
  await rename(signed, destination)
  console.log('Signed Shortcut saved to ' + destination)
} finally {
  await rm(temp, { recursive: true, force: true })
}
