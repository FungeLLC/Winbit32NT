/**
 * @fileoverview Input validation + JSON Schema generation for command
 * parameters. One implementation, used by both transports: the UI path
 * (`registry.execute`) and the agent path (the MCP tool-descriptor handler).
 *
 * Zero dependencies on purpose — the spec is small (flat primitives plus
 * enum/min/max), so a hand-rolled validator keeps the kernel dependency-free
 * and embeddable, matching the wallet-kit ethos.
 */

import type {
	CommandInput,
	CommandJsonSchema,
	CommandJsonSchemaProperty,
	CommandParam,
	CommandParams,
	CommandParamType,
} from './types.js';

/** True when `value` matches the primitive `type`. */
export const typeOk = (value: unknown, type: CommandParamType): boolean => {
	switch (type) {
		case 'string':
			return typeof value === 'string';
		case 'boolean':
			return typeof value === 'boolean';
		case 'number':
			return typeof value === 'number' && Number.isFinite(value);
		case 'integer':
			return typeof value === 'number' && Number.isInteger(value);
	}
};

const checkBounds = (
	commandName: string,
	key: string,
	spec: CommandParam,
	value: number,
): void => {
	if (typeof spec.minimum === 'number' && value < spec.minimum) {
		throw new Error(`${commandName}: param '${key}' must be >= ${spec.minimum}`);
	}
	if (typeof spec.maximum === 'number' && value > spec.maximum) {
		throw new Error(`${commandName}: param '${key}' must be <= ${spec.maximum}`);
	}
};

/**
 * Assert that `input` satisfies `params`. Throws `Error` with a clear,
 * agent-readable message on the first violation; returns void on success.
 * `null`/`undefined` count as "absent" (rejected only when `required`).
 */
export const assertCommandInput = (
	commandName: string,
	input: CommandInput,
	params: CommandParams,
): void => {
	for (const [key, spec] of Object.entries(params)) {
		const value = input?.[key];

		if (value === undefined || value === null) {
			if (spec.required) {
				throw new Error(`${commandName}: missing required param '${key}'`);
			}
			continue;
		}

		if (!typeOk(value, spec.type)) {
			throw new Error(`${commandName}: param '${key}' must be a ${spec.type}`);
		}

		if (spec.enum && !spec.enum.includes(value as string | number)) {
			throw new Error(
				`${commandName}: param '${key}' must be one of ${spec.enum.join(', ')}`,
			);
		}

		if (spec.type === 'number' || spec.type === 'integer') {
			checkBounds(commandName, key, spec, value as number);
		}
	}
};

/**
 * Build a minimal JSON Schema for a parameter map. Used for richer hosts,
 * the AI titlebar button and docs — the flat `params` map remains the
 * canonical wire form for the deployed MCP server.
 */
export const paramsToJsonSchema = (params: CommandParams): CommandJsonSchema => {
	const properties: Record<string, CommandJsonSchemaProperty> = {};
	const required: string[] = [];

	for (const [key, spec] of Object.entries(params)) {
		const property: CommandJsonSchemaProperty = {
			type: spec.type,
			description: spec.description,
		};
		if (spec.enum) property.enum = [...spec.enum];
		if (typeof spec.minimum === 'number') property.minimum = spec.minimum;
		if (typeof spec.maximum === 'number') property.maximum = spec.maximum;
		if (spec.default !== undefined) property.default = spec.default;
		properties[key] = property;
		if (spec.required) required.push(key);
	}

	const schema: CommandJsonSchema = {
		type: 'object',
		properties,
		additionalProperties: false,
	};
	if (required.length > 0) schema.required = required;
	return schema;
};
