// Stand-ins for the modules that only exist inside Herdr: enough to run `main.js` in node.
// Every element records what is asked of it, so a test can look at what was drawn.

const element = (tag, args = []) => {
  const node = { tag, args, calls: [], kids: [] }
  const proxy = new Proxy(node, {
    get: (target, name) => {
      if (name in target) return target[name]
      if (typeof name === 'symbol' || name === 'then') return undefined

      return (...values) => {
        if (name === 'when') {
          const [isOn, declare] = values
          if (isOn) declare(proxy)
        } else if (name === 'child') target.kids.push(values[0])
        else if (name === 'children') target.kids.push(...values[0])
        else target.calls.push([name, values])

        return proxy
      }
    },
  })

  return proxy
}

export class View {}
export const div = () => element('div')
export const image = path => element('image', [path])
export const v_flex = () => element('v_flex')
export const h_flex = () => element('h_flex')
export const Button = { new: id => element('button', [id]) }
export const ScrollHandle = { new: () => ({ offset: () => ({ y: 0 }) }) }

export const checking = () => true
export const exec = async () => ({ code: 0, stdout: '', stderr: '' })
export const home = () => '/home/demo'
export const nextCommand = () => new Promise(() => {})
export const panes = () => []
export const props = () => ({ granja: true, roots: ['/home/demo/.claude/projects'] })
export const settings = () => ({ zoom: 1 })
export const spaces = () => []
export const theme = () => new Proxy({ background: '#ffffff' }, { get: (target, name) => target[name] ?? '#333333' })
export const window = () => ({ visible: true })

export const exists = async () => false
export const readdir = async () => []
