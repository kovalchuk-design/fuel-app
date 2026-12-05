import { describe, expect, it } from 'vitest'
import { controlNumberText, numberWordsUk } from './words.ts'

describe('числівники', () => {
  it('15 → п\'ятнадцять', () => expect(numberWordsUk(15)).toBe("п'ятнадцять"))
  it('21, 40, 99', () => { expect(numberWordsUk(21)).toBe('двадцять один'); expect(numberWordsUk(40)).toBe('сорок'); expect(numberWordsUk(99)).toBe("дев'яносто дев'ять") })
  it('«Контрольне число» як у зразку: 15 ( п\'ятнадцять порядкових номерів)', () => expect(controlNumberText(15)).toBe("15 ( п'ятнадцять порядкових номерів)"))
  it('узгодження: 1, 2–4, 11–14, 21', () => {
    expect(controlNumberText(1)).toBe('1 ( один порядковий номер)')
    expect(controlNumberText(3)).toBe('3 ( три порядкові номери)')
    expect(controlNumberText(12)).toBe('12 ( дванадцять порядкових номерів)')
    expect(controlNumberText(21)).toBe('21 ( двадцять один порядковий номер)')
  })
})
