import type { RequestHandler } from 'express';
import type { LessonModel } from '#/models/lesson.js';
import { idParams } from '#/schemas/fields.js';
import { createLessonSchema, listLessonsSchema, updateLessonSchema } from '#/schemas/lesson.js';
import { parse } from '#/schemas/parse.js';
import { lessonView } from '#/views/lesson.js';
import { pageView } from '#/views/page.js';

export function lessonController(lessons: LessonModel) {
  const create: RequestHandler = async (request, response) => {
    const lesson = await lessons.create(parse(createLessonSchema, request.body));
    response.status(201).json(lessonView(lesson));
  };

  const list: RequestHandler = async (request, response) => {
    const filter = parse(listLessonsSchema, request.query);
    const { page, pageSize } = filter;
    const found = await lessons.list(filter);
    response.json(pageView({ ...found, page, pageSize }, lessonView));
  };

  const show: RequestHandler = async (request, response) => {
    const { id } = parse(idParams, request.params);
    response.json(lessonView(await lessons.get(id)));
  };

  const update: RequestHandler = async (request, response) => {
    const { id } = parse(idParams, request.params);
    const changes = parse(updateLessonSchema, request.body);
    response.json(lessonView(await lessons.update(id, changes)));
  };

  const cancel: RequestHandler = async (request, response) => {
    const { id } = parse(idParams, request.params);
    await lessons.cancel(id);
    response.status(204).end();
  };

  return { create, list, show, update, cancel };
}
