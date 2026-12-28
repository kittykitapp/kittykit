import {track} from '../analytics/analytics'
// A shared, select-only combobox. Arrow keys move the highlight without
// starting a conversion. Only a committed selection changes the file.
export class Menu {
  private button: HTMLButtonElement
  private list = document.createElement('div')
  private labels = new Map<string,string>()
  private active = 0
  private openedAt = { x:0, y:0 }
  value = ''
  onChange?: (value: string) => void
  repeatable=new Set<string>()

  constructor(id: string) {
    const button = this.button = document.querySelector<HTMLButtonElement>('#' + id)!
    const list = this.list
    list.id = id + 'Options'
    list.className = 'options'
    list.setAttribute('role','listbox')
    list.setAttribute('aria-label',button.getAttribute('aria-label')!)
    list.hidden = true
    list.popover = 'manual'
    button.after(list)
    button.setAttribute('aria-controls',list.id)
    button.setAttribute('aria-expanded','false')
    button.onclick = () => list.hidden ? this.open() : this.close()
    button.onkeydown = event => {
      const {key} = event
      if (key === 'Tab') return this.close()
      if (key === 'Escape' && list.hidden) return
      if (!['Enter',' ','ArrowUp','ArrowDown','Escape','Home','End'].includes(key)) return
      event.preventDefault()
      if (key === 'Escape') return this.close()
      if (list.hidden) {
        this.open()
        if (key !== 'Home' && key !== 'End') return
      }
      if (key === 'Enter' || key === ' ') return this.commit(this.active)
      this.highlight(key === 'Home' ? 0 : key === 'End' ? this.labels.size-1 :
        this.active + (key === 'ArrowUp' ? -1 : 1))
    }
    // Keep keyboard focus on the combobox when selecting with a pointer.
    list.onmousedown = event => { if ((event.target as Element).closest('[role=option]')) event.preventDefault() }
    list.onclick = event => {
      const option = (event.target as Element).closest<HTMLElement>('[role=option]')
      if (option) this.commit(Number(option.dataset.index))
    }
    const outside = (event: Event) => {
      const target = event.target as Node
      if (!list.hidden && !list.contains(target) && !button.contains(target)) this.close()
    }
    document.addEventListener('pointerdown',outside)
    window.addEventListener('resize', () => this.close())
    window.addEventListener('scroll', () => {
      // A pending scroll event can arrive after the tap that opens the menu.
      // Dismiss only if the viewport actually moved since we placed it.
      if(scrollX!==this.openedAt.x || scrollY!==this.openedAt.y)this.close()
    })
  }

  add(value: string, label: string) {
    if (this.labels.has(value)) return
    const option = document.createElement('div')
    option.id = this.list.id + '-' + this.labels.size
    option.dataset.index = String(this.labels.size)
    option.dataset.value = value
    option.tabIndex = -1
    option.setAttribute('role','option')
    option.setAttribute('aria-selected','false')
    option.textContent = label
    this.labels.set(value,label)
    this.list.append(option)
    if (this.labels.size === 1) this.select(value)
  }

  select(value: string) {
    this.value = value
    this.button.textContent = this.labels.get(value) ?? ''
    for (const option of this.list.querySelectorAll<HTMLElement>('[role=option]')) {
      option.setAttribute('aria-selected',String(option.dataset.value === value))
    }
  }

  clear() {
    this.close()
    this.onChange = undefined
    this.repeatable.clear()
    this.labels.clear()
    this.list.replaceChildren()
    this.select('')
  }

  private open() {
    const {list, button} = this
    if(button.id==='format') track('format_open')
    this.openedAt = { x:scrollX, y:scrollY }
    const rect = button.getBoundingClientRect()
    const above = rect.top > innerHeight - rect.bottom
    const width = Math.min(innerWidth-24,Math.max(rect.width,188))
    Object.assign(list.style, {
      width: width+'px', left: Math.max(12,Math.min(rect.left,innerWidth-width-12))+'px',
      top: above ? 'auto' : rect.bottom+8+'px',
      bottom: above ? innerHeight-rect.top+8+'px' : 'auto',
      maxHeight: Math.min(innerWidth < 561 ? 284 : 358,(above ? rect.top : innerHeight-rect.bottom)-20)+'px',
    })
    list.hidden = false
    list.showPopover?.()
    button.setAttribute('aria-expanded','true')
    this.highlight([...this.labels.keys()].indexOf(this.value))
  }

  private close() {
    if (this.list.hidden) return
    this.list.hidePopover?.()
    this.list.hidden = true
    this.button.setAttribute('aria-expanded','false')
    this.button.removeAttribute('aria-activedescendant')
  }

  private highlight(index: number) {
    this.active = Math.min(this.labels.size-1,Math.max(0,index))
    this.list.querySelector('.active')?.classList.remove('active')
    const item = this.list.children[this.active] as HTMLElement
    item.classList.add('active')
    this.button.setAttribute('aria-activedescendant',item.id)
    if (item.offsetTop < this.list.scrollTop) this.list.scrollTop = item.offsetTop
    else if (item.offsetTop + item.offsetHeight > this.list.scrollTop + this.list.clientHeight) {
      this.list.scrollTop = item.offsetTop + item.offsetHeight - this.list.clientHeight
    }
  }

  request(value: string) {
    if (!this.labels.has(value) || !this.onChange) return false
    if (value !== this.value) {
      this.select(value)
      this.onChange(value)
    }
    return true
  }

  private commit(index: number) {
    const value = [...this.labels.keys()][index]
    this.close()
    this.button.focus({preventScroll:true})
    if (value === this.value && !this.repeatable.has(value)) return
    this.select(value)
    this.onChange?.(value)
  }
}
