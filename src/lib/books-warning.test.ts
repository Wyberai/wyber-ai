import { describe, it, expect } from 'vitest'
import { isBooksRequest, BOOKS_WARNING } from './books-warning'

describe('the warning for apps that keep books', () => {
  it.each([
    'I run a small trading business in Karnataka. Build me an app to manage my expenses and accounts.',
    'A bookkeeping app for freelancers',
    'Billing software with GST invoices',
    'Track the ledger of each dealer',
    'Show me a profit and loss for each branch',
    'Keep my accounts in order',
  ])('is given for: %s', request => expect(isBooksRequest(request, 'saas')).toBe(true))

  it.each([
    'A to-do app with user accounts',
    'A social app where people follow accounts',
    'An expense splitter for a trip with friends',
    'A website for my accounting firm',
    'A landing page for our GST consultancy',
    'A gym booking app',
  ])('is not given for: %s', request => expect(isBooksRequest(request, 'app')).toBe(false))

  it('is never given for the website type', () => {
    expect(isBooksRequest('We are accountants offering GST filing', 'website')).toBe(false)
  })

  it('claims nothing it cannot know about the app that was built', () => {
    expect(BOOKS_WARNING).toContain('nobody has checked')
    expect(BOOKS_WARNING).not.toMatch(/demo|only in this browser|does not calculate/i)
  })
})
