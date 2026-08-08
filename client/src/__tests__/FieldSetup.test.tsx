/**
 * FieldSetup.test.tsx
 *
 * Tests for the FieldSetup page component.
 * Covers: field form validation, crop grid selection, submit flow,
 *         field list rendering, and delete behaviour.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import FieldSetup from '../pages/FieldSetup'

// ── Mocks ─────────────────────────────────────────────────────────────────────

const mockNavigate = vi.fn()
vi.mock('react-router-dom', async (importOriginal) => {
  const actual = await importOriginal<typeof import('react-router-dom')>()
  return { ...actual, useNavigate: () => mockNavigate }
})

const mockAuthFetch = vi.fn()
vi.mock('../lib/api', () => ({ authFetch: (...args: any[]) => mockAuthFetch(...args) }))

// ── Helpers ───────────────────────────────────────────────────────────────────

function renderSetup() {
  return render(
    <MemoryRouter>
      <FieldSetup />
    </MemoryRouter>
  )
}

function mockFieldsResponse(fields: object[] = []) {
  mockAuthFetch.mockResolvedValueOnce({
    ok: true,
    json: async () => fields,
  })
}

// ── Tests ─────────────────────────────────────────────────────────────────────

beforeEach(() => {
  vi.clearAllMocks()
})

describe('FieldSetup — initial render', () => {
  it('shows the page heading', async () => {
    mockFieldsResponse()
    renderSetup()
    expect(await screen.findByText('Set up your fields')).toBeInTheDocument()
  })

  it('shows the field name input', async () => {
    mockFieldsResponse()
    renderSetup()
    expect(await screen.findByPlaceholderText('e.g. North Block')).toBeInTheDocument()
  })

  it('shows all 6 crop options', async () => {
    mockFieldsResponse()
    renderSetup()
    await screen.findByText('Set up your fields')
    expect(screen.getByText('Tomato')).toBeInTheDocument()
    expect(screen.getByText('Wheat')).toBeInTheDocument()
    expect(screen.getByText('Cotton')).toBeInTheDocument()
    expect(screen.getByText('Rice')).toBeInTheDocument()
    expect(screen.getByText('Maize')).toBeInTheDocument()
    expect(screen.getByText('Other')).toBeInTheDocument()
  })
})

describe('FieldSetup — form validation', () => {
  it('shows error when field name is missing', async () => {
    mockFieldsResponse()
    renderSetup()
    await screen.findByText('Set up your fields')

    // Select a crop so only the name is missing
    fireEvent.click(screen.getByText('Tomato'))

    // Submit via the Add another field button
    fireEvent.click(screen.getByRole('button', { name: /add another field/i }))
    await waitFor(() =>
      expect(screen.getByText('Field name is required.')).toBeInTheDocument()
    )
  })

  it('shows error when crop is not selected', async () => {
    mockFieldsResponse()
    renderSetup()
    await screen.findByText('Set up your fields')

    fireEvent.change(screen.getByPlaceholderText('e.g. North Block'), {
      target: { value: 'North Block' },
    })

    fireEvent.click(screen.getByRole('button', { name: /add another field/i }))
    await waitFor(() =>
      expect(screen.getByText('Please select a crop.')).toBeInTheDocument()
    )
  })

  it('shows error when "Other" is selected but no custom crop entered', async () => {
    mockFieldsResponse()
    renderSetup()
    await screen.findByText('Set up your fields')

    fireEvent.change(screen.getByPlaceholderText('e.g. North Block'), {
      target: { value: 'North Block' },
    })
    fireEvent.click(screen.getByText('Other'))
    // The custom crop input appears but we leave it blank
    fireEvent.click(screen.getByRole('button', { name: /add another field/i }))
    await waitFor(() =>
      expect(screen.getByText('Please enter your crop name.')).toBeInTheDocument()
    )
  })
})

describe('FieldSetup — successful submit', () => {
  it('calls authFetch POST and refreshes the field list on success', async () => {
    // Initial GET
    mockFieldsResponse([])
    renderSetup()
    await screen.findByText('Set up your fields')

    // Fill form
    fireEvent.change(screen.getByPlaceholderText('e.g. North Block'), {
      target: { value: 'South Field' },
    })
    fireEvent.click(screen.getByText('Wheat'))

    // POST response
    mockAuthFetch.mockResolvedValueOnce({ ok: true, json: async () => ({ id: 'f1', name: 'South Field', crop: 'Wheat' }) })
    // Follow-up GET after save
    mockAuthFetch.mockResolvedValueOnce({ ok: true, json: async () => [{ id: 'f1', name: 'South Field', crop: 'Wheat' }] })

    fireEvent.click(screen.getByRole('button', { name: /add another field/i }))

    await waitFor(() => {
      const postCall = mockAuthFetch.mock.calls.find(
        (c: any[]) => c[0] === '/api/fields' && c[1]?.method === 'POST'
      )
      expect(postCall).toBeTruthy()
    })
  })
})

describe('FieldSetup — server error', () => {
  it('shows the server error message when POST fails', async () => {
    mockFieldsResponse([])
    renderSetup()
    await screen.findByText('Set up your fields')

    fireEvent.change(screen.getByPlaceholderText('e.g. North Block'), {
      target: { value: 'Broken Field' },
    })
    fireEvent.click(screen.getByText('Rice'))

    mockAuthFetch.mockResolvedValueOnce({
      ok: false,
      json: async () => ({ error: 'Duplicate field name' }),
    })

    fireEvent.click(screen.getByRole('button', { name: /add another field/i }))

    await waitFor(() =>
      expect(screen.getByText('Duplicate field name')).toBeInTheDocument()
    )
  })
})

describe('FieldSetup — existing fields list', () => {
  it('renders existing fields from GET /api/fields', async () => {
    mockFieldsResponse([
      { id: 'f1', name: 'North Block', crop: 'Tomato', acreage: 5 },
      { id: 'f2', name: 'South Field', crop: 'Wheat', acreage: null },
    ])
    renderSetup()
    await waitFor(() => {
      expect(screen.getByText('North Block')).toBeInTheDocument()
      expect(screen.getByText('South Field')).toBeInTheDocument()
    })
  })

  it('removes a field from the list after successful delete', async () => {
    mockFieldsResponse([
      { id: 'f1', name: 'North Block', crop: 'Tomato', acreage: 5 },
    ])
    renderSetup()
    await screen.findByText('North Block')

    mockAuthFetch.mockResolvedValueOnce({ ok: true, json: async () => ({}) })

    // Find and click the delete button for this field (aria-label="Delete North Block")
    const deleteBtn = screen.getByRole('button', { name: 'Delete North Block' })
    fireEvent.click(deleteBtn)

    await waitFor(() =>
      expect(screen.queryByText('North Block')).not.toBeInTheDocument()
    )
  })
})
