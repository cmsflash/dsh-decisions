/** Every tool returns one short text block. */
export const textOutput = {
    schema: {
        type: 'object', additionalProperties: false,
        properties: { text: { type: 'string', required: true } },
    },
    render: (_args, value) => [{ type: 'text', text: value.text }],
};
//# sourceMappingURL=deps.js.map