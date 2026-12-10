import { describe, expect, it } from 'vitest'
import { describeVideoTool, findVideoUrl } from './mcp'
import type { RawTool } from '@/lib/mcp-client/client'

const tool = (name: string, description: string, schema: object): RawTool => ({ name, description, inputSchema: { type: 'object', ...schema } } as RawTool)

describe('video tools on a person\'s MCP server', () => {
  it('finds the input that takes the command, and flags tools that need more', () => {
    expect(describeVideoTool(tool('generate_video', 'Make a video from text', { properties: { prompt: { type: 'string' }, duration: { type: 'number' } }, required: ['prompt'] }))).toMatchObject({ promptInput: 'prompt', needsMore: [], likely: true })
    expect(describeVideoTool(tool('animate_image', 'Animate a picture', { properties: { image_url: { type: 'string' }, prompt: { type: 'string' } }, required: ['image_url', 'prompt'] }))).toMatchObject({ promptInput: 'prompt', needsMore: ['image_url'] })
    expect(describeVideoTool(tool('list_things', 'Lists things', { properties: {} }))).toMatchObject({ promptInput: null, likely: false })
  })
  it('finds a video address in what the tool answered', () => {
    expect(findVideoUrl([{ type: 'resource_link', uri: 'https://cdn.example.com/out' }])).toBe('https://cdn.example.com/out')
    expect(findVideoUrl([{ type: 'text', text: 'Done! Your video: https://cdn.example.com/a/b.mp4?sig=1 enjoy' }])).toBe('https://cdn.example.com/a/b.mp4?sig=1')
    expect(findVideoUrl([{ type: 'text', text: '{"status":"ok","video_url":"https:\\/\\/cdn.example.com\\/v"}' }])).toBe('https://cdn.example.com/v')
    expect(findVideoUrl([{ type: 'text', text: 'Job queued, id 123' }])).toBeNull()
    expect(findVideoUrl([{ type: 'resource_link', uri: 'http://insecure.example.com/v.mp4' }])).toBeNull()
  })
})
