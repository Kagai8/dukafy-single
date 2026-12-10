@extends('errors.layout')

@section('code', '403')
@section('title', 'Access denied')
@section('message', "You don't have permission to view this page. Ask an administrator if you believe this is a mistake.")
@section('hint', 'Request access from your branch administrator.')
