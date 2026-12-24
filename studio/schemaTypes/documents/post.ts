import {DocumentTextIcon} from '@sanity/icons'
import {defineArrayMember, defineField, defineType} from 'sanity'

const apiVersion = '2026-11-07'

export const post = defineType({
  name: 'post',
  title: 'Post',
  type: 'document',
  icon: DocumentTextIcon,
  description:
    'Blog post synced from the Notion Blog Editorial Calendar. Synced fields are replaced the next time that post is published.',
  fieldsets: [
    {
      name: 'sync',
      title: 'Sync',
      options: {collapsible: true, collapsed: true},
    },
  ],
  fields: [
    defineField({
      name: 'title',
      type: 'string',
      validation: (rule) => rule.required(),
    }),
    defineField({
      name: 'slug',
      type: 'slug',
      options: {source: 'title'},
      validation: (rule) =>
        rule.required().custom(async (value, context) => {
          const slug = value?.current
          if (!slug) return 'A slug is required'
          if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) {
            return 'Use lowercase letters, numbers, and hyphens'
          }
          if (slug === 'api' || slug === 'projects') {
            return 'This slug is reserved'
          }

          const client = context.getClient({apiVersion})
          const id = context.document?._id?.replace(/^drafts\./, '')
          const count = await client.fetch(
            `count(*[_type == "post" && slug.current == $slug && !(_id in path("drafts.**")) && _id != $id])`,
            {slug, id},
          )
          return count === 0 || 'This slug is already used by another post'
        }),
    }),
    defineField({
      name: 'publishStatus',
      title: 'Publish status',
      type: 'string',
      description: 'Controls whether the post is visible on the website.',
      initialValue: 'draft',
      options: {
        layout: 'radio',
        list: [
          {title: 'Draft', value: 'draft'},
          {title: 'Ready for review', value: 'readyForReview'},
          {title: 'Published', value: 'published'},
          {title: 'Unpublished', value: 'unpublished'},
        ],
      },
    }),
    defineField({
      name: 'publishedAt',
      title: 'Publish date',
      type: 'date',
    }),
    defineField({
      name: 'contentTypes',
      title: 'Content types',
      type: 'array',
      of: [defineArrayMember({type: 'string'})],
      options: {layout: 'tags'},
    }),
    defineField({
      name: 'body',
      type: 'array',
      of: [
        defineArrayMember({type: 'block'}),
        defineArrayMember({
          type: 'image',
          options: {hotspot: true},
          fields: [
            defineField({
              name: 'alt',
              title: 'Alternative text',
              type: 'string',
            }),
          ],
        }),
      ],
    }),
    defineField({
      name: 'notionPageId',
      title: 'Notion page ID',
      type: 'string',
      fieldset: 'sync',
      readOnly: true,
      validation: (rule) =>
        rule.custom(async (value, context) => {
          if (!value) return true
          const client = context.getClient({apiVersion})
          const id = context.document?._id?.replace(/^drafts\./, '')
          const count = await client.fetch(
            `count(*[_type == "post" && notionPageId == $notionPageId && !(_id in path("drafts.**")) && _id != $id])`,
            {notionPageId: value, id},
          )
          return count === 0 || 'Another post is already synced from this Notion page'
        }),
    }),
    defineField({
      name: 'sourceUpdatedAt',
      title: 'Source updated',
      type: 'datetime',
      fieldset: 'sync',
      readOnly: true,
    }),
    defineField({
      name: 'lastSyncedAt',
      title: 'Last synced',
      type: 'datetime',
      fieldset: 'sync',
      readOnly: true,
    }),
  ],
  preview: {
    select: {
      title: 'title',
      subtitle: 'publishStatus',
    },
  },
})
