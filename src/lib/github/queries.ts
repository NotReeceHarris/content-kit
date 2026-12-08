/**
 * GraphQL documents. tests/queries.test.ts validates each of them against
 * GitHub's published schema.
 */

export const LIST_DIR = `
	query ($owner: String!, $name: String!, $expression: String!, $text: Boolean!) {
		repository(owner: $owner, name: $name) {
			object(expression: $expression) {
				... on Tree {
					entries {
						name
						type
						oid
						object {
							... on Blob {
								byteSize
								isTruncated
								text @include(if: $text)
							}
						}
					}
				}
			}
		}
	}
`;

/** Branch head plus the blob id of each given path at that commit */
export function headQuery(paths: number): string {
	const indexes = Array.from({ length: paths }, (_, i) => i);
	const variables = indexes.map((i) => `, $p${i}: String!`).join('');
	const fields = indexes.map((i) => `p${i}: file(path: $p${i}) { oid }`).join('\n');
	return `
		query ($owner: String!, $name: String!, $ref: String!${variables}) {
			repository(owner: $owner, name: $name) {
				ref(qualifiedName: $ref) {
					target {
						oid
						... on Commit {
							committedDate
							${fields}
						}
					}
				}
			}
		}
	`;
}

export const CREATE_COMMIT = `
	mutation ($input: CreateCommitOnBranchInput!) {
		createCommitOnBranch(input: $input) {
			commit {
				oid
				url
			}
		}
	}
`;
